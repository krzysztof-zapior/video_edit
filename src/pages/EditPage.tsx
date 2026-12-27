import { useRef, useState } from "react";
import { Inspector } from "../components/Inspector";
import { MediaPool } from "../components/MediaPool";
import { Timeline } from "../components/timeline/Timeline";
import { ViewerSlot } from "../components/Viewer";

const MIN_TIMELINE = 180;

export function EditPage() {
  const [timelineHeight, setTimelineHeight] = useState(() => Math.round(window.innerHeight * 0.42));
  const pageRef = useRef<HTMLDivElement>(null);

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const start = timelineHeight;
    const max = (pageRef.current?.clientHeight ?? 800) - 220;
    const move = (ev: PointerEvent) => setTimelineHeight(Math.min(max, Math.max(MIN_TIMELINE, start - (ev.clientY - startY))));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="edit-page" ref={pageRef} style={{ gridTemplateRows: `1fr 6px ${timelineHeight}px` }}>
      <div className="edit-upper">
        <MediaPool />
        <ViewerSlot />
        <Inspector withMixer />
      </div>
      <div className="splitter" onPointerDown={startResize} />
      <Timeline />
    </div>
  );
}
