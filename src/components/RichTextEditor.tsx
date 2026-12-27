// Text+ editor: one field that shows each character's own look while typing,
// with a toolbar (typeface, size, B/I/U, colour) and Ctrl+B / Ctrl+I / Ctrl+U.
// The DOM is rebuilt from the title's content and spans; every edit goes through
// the model, so what is shown is always exactly what the title holds.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { parseColor } from "edit-shared/color";
import { clearRange, remapSpans, resolveChars, styleRange, type ResolvedChar, type SpanStyle } from "edit-shared/model/textSpans";
import type { TextSpan, TextStyle } from "edit-shared/model/project";
import { useEditor } from "../store/editor";
import { FontPicker } from "edit-shared/FontPicker";

type Patch = Partial<SpanStyle>;
type Apply = (fn: (t: TextStyle) => void) => void;
type Snapshot = { content: string; spans?: TextSpan[]; sel: [number, number] };

/** Characters from..to as runs of one look; selection edges split runs so they can be marked. */
function runsOf(s: TextStyle, cuts: number[]) {
  const chars = resolveChars(s);
  const runs: { from: number; text: string; style: ResolvedChar }[] = [];
  const same = (a: ResolvedChar, b: ResolvedChar) =>
    a.color === b.color && a.weight === b.weight && a.italic === b.italic && a.underline === b.underline && a.font === b.font && a.scale === b.scale;
  chars.forEach((c, i) => {
    const last = runs[runs.length - 1];
    if (last && same(last.style, c) && !cuts.includes(i)) last.text += s.content[i];
    else runs.push({ from: i, text: s.content[i], style: c });
  });
  return runs;
}

/** Character offset of a DOM position inside the editor. */
function offsetOf(root: HTMLElement, node: Node, off: number): number {
  const r = document.createRange();
  r.setStart(root, 0);
  r.setEnd(node, off);
  return r.toString().length;
}

/** DOM position of a character offset; after a line break it goes to the next line. */
function pointAt(root: HTMLElement, off: number): [Node, number] {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let acc = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const len = n.textContent!.length;
    if (off < acc + len || (off === acc + len && !n.textContent!.endsWith("\n"))) return [n, off - acc];
    acc += len;
  }
  // End of the text: before the placeholder line break, if any.
  const tail = root.lastChild?.nodeName === "BR" ? root.childNodes.length - 1 : root.childNodes.length;
  return [root, tail];
}

const sameStyle = (a: Patch, b: Patch) => JSON.stringify(a) === JSON.stringify(b);

export function RichTextEditor({ s, live, commit }: { s: TextStyle; live: Apply; commit: Apply }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const sRef = useRef(s);
  sRef.current = s;
  const [sel, setSelState] = useState<[number, number]>([s.content.length, s.content.length]);
  const selRef = useRef(sel);
  const setSel = (v: [number, number]) => {
    selRef.current = v;
    setSelState((old) => (old[0] === v[0] && old[1] === v[1] ? old : v));
  };
  /** Style for the next typed letters, set with no selection (caret at `at`). */
  const [pending, setPendingState] = useState<{ at: number; patch: Patch } | null>(null);
  const pendingRef = useRef(pending);
  const setPending = (p: typeof pending) => {
    pendingRef.current = p;
    setPendingState(p);
  };
  const [focused, setFocused] = useState(false);
  const composing = useRef(false);
  /** Selection to put back once the DOM is rebuilt. */
  const restore = useRef<[number, number] | null>(null);
  const undoStack = useRef<Snapshot[]>([]);
  const redoStack = useRef<Snapshot[]>([]);
  const lastPush = useRef({ time: 0, kind: "" });
  const built = useRef("");

  const isFocused = () => document.activeElement === root.current;
  const applyFor = (): Apply => (isFocused() ? live : commit);

  const readSel = (): [number, number] | null => {
    const el = root.current;
    const ds = window.getSelection();
    if (!el || !ds || !ds.anchorNode || !el.contains(ds.anchorNode) || !el.contains(ds.focusNode)) return null;
    const a = offsetOf(el, ds.anchorNode, ds.anchorOffset);
    const b = offsetOf(el, ds.focusNode!, ds.focusOffset);
    return [Math.min(a, b), Math.max(a, b)];
  };

  /** Scrolls the field so the caret is in view: the browser only does so for its own edits. */
  const reveal = () => {
    const el = root.current;
    const ds = window.getSelection();
    if (!el || !ds?.focusNode || el.scrollHeight <= el.clientHeight) return;
    const r = document.createRange();
    r.setStart(ds.focusNode, ds.focusOffset);
    let box: DOMRect | undefined = r.getClientRects()[0];
    // On an empty line the caret has no box of its own: the line break at the end does.
    if (!box && el.lastChild?.nodeName === "BR") box = (el.lastChild as HTMLElement).getBoundingClientRect();
    if (!box) return;
    const view = el.getBoundingClientRect();
    if (box.bottom > view.bottom - 6) el.scrollTop += box.bottom - view.bottom + 6;
    else if (box.top < view.top + 6) el.scrollTop -= view.top + 6 - box.top;
  };

  const putSel = ([a, b]: [number, number]) => {
    const el = root.current;
    const ds = window.getSelection();
    if (!el || !ds) return;
    const len = sRef.current.content.length;
    const [n1, o1] = pointAt(el, Math.min(a, len));
    const [n2, o2] = pointAt(el, Math.min(b, len));
    ds.setBaseAndExtent(n1, o1, n2, o2);
    reveal();
  };

  // Rebuilds the field whenever the title's look changes.
  // The selection is only marked while the field is not focused, and only when there is one:
  // gaining focus must not rebuild the field for nothing (see onPointerDown).
  const marked = !focused && sel[1] > sel[0] ? sel : null;
  const runs = runsOf(s, marked ?? []);
  const tail = !s.content || s.content.endsWith("\n");
  const key = JSON.stringify([runs, tail, marked]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || composing.current) return;
    if (built.current !== key) {
      built.current = key;
      // Rebuilding drops the caret: keep it where it was.
      const keep = isFocused() ? readSel() : null;
      if (keep && !restore.current) restore.current = keep;
      el.replaceChildren(
        ...runs.map((r) => {
          const span = document.createElement("span");
          span.textContent = r.text;
          span.style.color = r.style.color;
          span.style.fontWeight = String(r.style.weight);
          span.style.fontStyle = r.style.italic ? "italic" : "normal";
          span.style.textDecoration = r.style.underline ? "underline" : "none";
          span.style.fontFamily = `"${r.style.font}", "Segoe UI", sans-serif`;
          span.style.fontSize = `${Math.min(3, r.style.scale)}em`;
          if (marked && r.from >= marked[0] && r.from < marked[1]) span.className = "sel";
          return span;
        }),
        ...(tail ? [document.createElement("br")] : []),
      );
    }
    if (restore.current && isFocused()) {
      putSel(restore.current);
      restore.current = null;
    }
  });

  const remember = (kind: string) => {
    const now = performance.now();
    // Typing runs of letters undo together.
    const merge = kind === "type" && lastPush.current.kind === "type" && now - lastPush.current.time < 1000;
    lastPush.current = { time: now, kind };
    if (merge) return;
    const cur = sRef.current;
    undoStack.current.push({ content: cur.content, spans: cur.spans, sel: selRef.current });
    if (undoStack.current.length > 200) undoStack.current.shift();
    redoStack.current = [];
  };

  const restoreSnapshot = (from: Snapshot[], to: Snapshot[]) => {
    const snap = from.pop();
    if (!snap) return;
    const cur = sRef.current;
    to.push({ content: cur.content, spans: cur.spans, sel: selRef.current });
    lastPush.current = { time: 0, kind: "" };
    restore.current = snap.sel;
    setSel(snap.sel);
    live((tx) => {
      tx.content = snap.content;
      tx.spans = snap.spans;
    });
  };

  /** Replaces characters from..to with `text`; new letters take the pending style, if any. */
  const replace = (from: number, to: number, text: string, kind: string) => {
    const cur = sRef.current;
    if (from === to && !text) return;
    remember(kind);
    const content = cur.content.slice(0, from) + text + cur.content.slice(to);
    let spans = remapSpans(cur, content);
    const p = pendingRef.current;
    if (text && p && p.at === from) spans = styleRange({ ...cur, content, spans }, from, from + text.length, p.patch);
    const caret = from + text.length;
    setPending(p && text ? null : p);
    restore.current = [caret, caret];
    setSel([caret, caret]);
    live((tx) => {
      tx.content = content;
      tx.spans = spans;
    });
  };

  /** Look at the selection start, or of the letter before the caret, with the pending style on top. */
  const styleAt = (): ResolvedChar => {
    const cur = sRef.current;
    const chars = resolveChars(cur);
    const [a, b] = selRef.current;
    const base: ResolvedChar = chars[b > a ? a : a - 1] ??
      chars[0] ?? { color: cur.color, weight: cur.weight, italic: cur.italic, underline: !!cur.underline, font: cur.font, scale: 1 };
    const p = pendingRef.current;
    return p && b === a && p.at === a ? { ...base, ...p.patch } : base;
  };

  /**
   * Styles the selection, or with none, the letters typed next. `refocus` puts the caret
   * back in the field afterwards (not for fields still being typed in, like the size).
   */
  const applyStyle = (patch: Patch, apply: Apply = applyFor(), refocus = true) => {
    const [a, b] = selRef.current;
    if (b > a) {
      const spans = styleRange(sRef.current, a, b, patch);
      restore.current = [a, b];
      apply((tx) => void (tx.spans = spans));
      return;
    }
    const p = pendingRef.current;
    const next = { ...(p && p.at === a ? p.patch : {}), ...patch };
    if (!p || !sameStyle(p.patch, next) || p.at !== a) setPending({ at: a, patch: next });
    if (refocus && !isFocused()) {
      restore.current = [a, b];
      root.current?.focus();
    }
  };

  const toggle = (what: "bold" | "italic" | "underline") => {
    const c = styleAt();
    if (what === "bold") applyStyle({ weight: c.weight >= 700 ? 400 : 700 });
    if (what === "italic") applyStyle({ italic: !c.italic });
    if (what === "underline") applyStyle({ underline: !c.underline });
  };

  // Native input events: every change is made on the model, never by the browser.
  useEffect(() => {
    const el = root.current!;
    const onBeforeInput = (e: InputEvent) => {
      const type = e.inputType;
      if (type === "insertCompositionText") return; // finished in compositionend
      e.preventDefault();
      const target = e.getTargetRanges()[0];
      let [from, to] = selRef.current;
      const cur = readSel();
      if (cur) [from, to] = cur;
      if (target && !target.collapsed) {
        from = offsetOf(el, target.startContainer, target.startOffset);
        to = offsetOf(el, target.endContainer, target.endOffset);
      }
      const content = sRef.current.content;
      if (type === "formatBold") return toggle("bold");
      if (type === "formatItalic") return toggle("italic");
      if (type === "formatUnderline") return toggle("underline");
      if (type === "historyUndo") return restoreSnapshot(undoStack.current, redoStack.current);
      if (type === "historyRedo") return restoreSnapshot(redoStack.current, undoStack.current);
      if (type === "insertText" || type === "insertReplacementText") return replace(from, to, e.data ?? e.dataTransfer?.getData("text/plain") ?? "", "type");
      if (type === "insertLineBreak" || type === "insertParagraph") return replace(from, to, "\n", "line");
      if (type.startsWith("insertFrom")) return replace(from, to, (e.dataTransfer?.getData("text/plain") ?? e.data ?? "").replace(/\r\n?/g, "\n"), "paste");
      if (type.startsWith("delete")) {
        if (from === to) {
          // One character (a surrogate pair counts as one).
          if (type.includes("Backward")) from = Math.max(0, from - (/[\udc00-\udfff]/.test(content[from - 1] ?? "") ? 2 : 1));
          else to = Math.min(content.length, to + (/[\ud800-\udbff]/.test(content[to] ?? "") ? 2 : 1));
        }
        return replace(from, to, "", "delete");
      }
    };
    const onCompositionStart = () => (composing.current = true);
    const onCompositionEnd = () => {
      composing.current = false;
      // Take whatever the input method typed, as an edit of the model.
      const next = el.textContent ?? "";
      const prev = sRef.current.content;
      let a = 0;
      while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
      let b = 0;
      while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
      built.current = ""; // the browser changed the DOM: rebuild it
      replace(a, prev.length - b, next.slice(a, next.length - b), "type");
    };
    const onSelectionChange = () => {
      const cur = readSel();
      if (!cur) return;
      setSel(cur);
      const p = pendingRef.current;
      if (p && (cur[0] !== p.at || cur[1] !== p.at)) setPending(null);
    };
    el.addEventListener("beforeinput", onBeforeInput);
    el.addEventListener("compositionstart", onCompositionStart);
    el.addEventListener("compositionend", onCompositionEnd);
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      el.removeEventListener("beforeinput", onBeforeInput);
      el.removeEventListener("compositionstart", onCompositionStart);
      el.removeEventListener("compositionend", onCompositionEnd);
      document.removeEventListener("selectionchange", onSelectionChange);
    };
  });

  /**
   * A press focuses the field before the browser has put the caret where it was pressed.
   * Rebuilding the field in between leaves the caret in a node that is gone (no caret, dead
   * arrow keys), so the focused look waits until the press ends.
   */
  const pressing = useRef(false);
  const onPointerDown = () => {
    pressing.current = true;
    const end = () => {
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      pressing.current = false;
      if (isFocused()) setFocused(true);
    };
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.ctrlKey && !e.altKey) {
      const action = { b: "bold", i: "italic", u: "underline" }[k] as "bold" | "italic" | "underline" | undefined;
      if (action) {
        e.preventDefault();
        toggle(action);
      } else if (k === "z" || k === "y") {
        e.preventDefault();
        if (k === "y" || e.shiftKey) restoreSnapshot(redoStack.current, undoStack.current);
        else restoreSnapshot(undoStack.current, redoStack.current);
      }
    } else if (e.key === "Escape") root.current?.blur();
  };

  const cur = styleAt();
  const hasSel = sel[1] > sel[0];
  /** Toolbar buttons keep the caret and selection in the field. */
  const keep = (e: React.PointerEvent) => e.preventDefault();
  // Size and colour fields are one undo step each while focused.
  const gesture = { onFocus: () => useEditor.getState().beginGesture(), onBlur: () => useEditor.getState().endGesture() };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar">
        <FontPicker label={t("text.family")} value={cur.font} onChange={(f) => applyStyle({ font: f }, commit)} />
        <label className="rich-size" title={t("text.size")}>
          <input
            type="number"
            min={4}
            max={2000}
            value={Math.round(s.size * cur.scale)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v > 0) applyStyle({ scale: v / s.size }, live, false);
            }}
            {...gesture}
          />
          <span>px</span>
        </label>
        <button className={`fmt-btn ${cur.weight >= 700 ? "active" : ""}`} onPointerDown={keep} onClick={() => toggle("bold")} title={`${t("text.bold")} (Ctrl+B)`}>
          <b>B</b>
        </button>
        <button className={`fmt-btn ${cur.italic ? "active" : ""}`} onPointerDown={keep} onClick={() => toggle("italic")} title={`${t("text.italic")} (Ctrl+I)`}>
          <i>I</i>
        </button>
        <button className={`fmt-btn ${cur.underline ? "active" : ""}`} onPointerDown={keep} onClick={() => toggle("underline")} title={`${t("text.underline")} (Ctrl+U)`}>
          <u>U</u>
        </button>
        <input
          type="color"
          className="rich-color"
          title={t("text.color")}
          value={parseColor(cur.color).hex}
          onChange={(e) => applyStyle({ color: e.target.value }, live, false)}
          {...gesture}
        />
        <button
          className="fmt-btn"
          onPointerDown={keep}
          disabled={!hasSel}
          onClick={() => {
            const [a, b] = selRef.current;
            const spans = clearRange(sRef.current, a, b);
            applyFor()((tx) => void (tx.spans = spans));
          }}
          title={t("text.plus.clear")}
        >
          T<sub>x</sub>
        </button>
      </div>
      <div
        ref={root}
        className="rich-input"
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        style={{ fontFamily: `"${s.font}"`, textAlign: s.align }}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onFocus={() => {
          if (!pressing.current) setFocused(true);
          useEditor.getState().beginGesture();
        }}
        onBlur={() => {
          setFocused(false);
          lastPush.current = { time: 0, kind: "" };
          useEditor.getState().endGesture();
        }}
      />
      <p className="field-hint">{t("text.plus.editorHint")}</p>
    </div>
  );
}
