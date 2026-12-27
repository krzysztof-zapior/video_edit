// Client for the loopback WebSocket frame transport (see src-tauri/src/frame_server.rs).
import { backend } from "../lib/backend";

export class FrameSocket {
  private waiters: { resolve: () => void; reject: (e: Error) => void }[] = [];

  private constructor(private ws: WebSocket) {
    ws.onmessage = (e) => {
      const w = this.waiters.shift();
      if (!w) return;
      const msg = String(e.data);
      if (msg === "ok") w.resolve();
      else w.reject(new Error(msg.replace(/^err:/, "")));
    };
    ws.onclose = () => {
      for (const w of this.waiters.splice(0)) w.reject(new Error("Frame connection closed"));
    };
  }

  /** Connects to the frame server; resolves null when it is unavailable. */
  static async open(timeoutMs = 3000): Promise<FrameSocket | null> {
    const info = await backend.frameServer().catch(() => null);
    if (!info) return null;
    return new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${info.port}/${info.token}`);
      ws.binaryType = "arraybuffer";
      const timer = setTimeout(() => {
        ws.close();
        resolve(null);
      }, timeoutMs);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve(new FrameSocket(ws));
      };
      ws.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
    });
  }

  /** Resolves once the backend has queued the frame for FFmpeg. */
  send(frame: Uint8Array<ArrayBuffer>): Promise<void> {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.ws.send(frame);
    });
  }

  close() {
    this.ws.close();
  }
}
