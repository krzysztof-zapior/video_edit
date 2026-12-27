import { describe, expect, it } from "vitest";
import { clearRange, remapSpans, resolveChars, styleRange } from "edit-shared/model/textSpans";
import { BASE_TEXT } from "./titles";
import type { TextStyle } from "edit-shared/model/project";

const title = (content: string, spans?: TextStyle["spans"]): TextStyle => ({ ...structuredClone(BASE_TEXT), content, spans });

describe("Text+ spans", () => {
  it("styles a range and merges neighbours with the same look", () => {
    let s = title("Hello world");
    s.spans = styleRange(s, 0, 3, { color: "#ff0000" });
    s.spans = styleRange(s, 3, 5, { color: "#ff0000" });
    expect(s.spans).toEqual([{ from: 0, to: 5, color: "#ff0000" }]);
    s.spans = styleRange(s, 2, 8, { scale: 2 });
    expect(s.spans).toEqual([
      { from: 0, to: 2, color: "#ff0000" },
      { from: 2, to: 5, color: "#ff0000", scale: 2 },
      { from: 5, to: 8, scale: 2 },
    ]);
    const chars = resolveChars(s);
    expect(chars[0]).toEqual({ color: "#ff0000", weight: BASE_TEXT.weight, italic: false, underline: false, font: BASE_TEXT.font, scale: 1 });
    expect(chars[9].color).toBe(BASE_TEXT.color);
  });

  it("underlines a range, or the whole title", () => {
    const s = title("ab cd", styleRange(title("ab cd"), 3, 5, { underline: true }));
    expect(resolveChars(s).map((c) => c.underline)).toEqual([false, false, false, true, true]);
    expect(resolveChars({ ...s, underline: true }).every((c) => c.underline)).toBe(true);
    expect(clearRange(s, 0, 5)).toBeUndefined();
  });

  it("clears styling back to the title style", () => {
    const s = title("abcdef", [{ from: 0, to: 6, italic: true }]);
    expect(clearRange(s, 2, 4)).toEqual([
      { from: 0, to: 2, italic: true },
      { from: 4, to: 6, italic: true },
    ]);
    expect(clearRange(s, 0, 6)).toBeUndefined();
  });

  it("keeps styles on their characters when the text is edited", () => {
    const s = title("one TWO three", [{ from: 4, to: 7, color: "#ffd34d" }]);
    // Typing before the styled word moves it.
    expect(remapSpans(s, ">> one TWO three")).toEqual([{ from: 7, to: 10, color: "#ffd34d" }]);
    // Typing at the end of the styled word extends it.
    expect(remapSpans(s, "one TWOS three")).toEqual([{ from: 4, to: 8, color: "#ffd34d" }]);
    // Deleting part of it shrinks it.
    expect(remapSpans(s, "one T three")).toEqual([{ from: 4, to: 5, color: "#ffd34d" }]);
    expect(remapSpans(s, "one three")).toBeUndefined();
  });
});
