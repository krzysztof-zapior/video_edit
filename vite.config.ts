import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  // edit-shared (../edit-shared) is TypeScript source shared with the sibling app, not a built
  // package. It is loaded from its own directory as source: through node_modules Vite would treat
  // it as a dependency and tell the webview to cache it for a year, so edits there would not
  // show up in `tauri dev`. Its own imports (react, @tauri-apps/api) are taken from this app.
  // (TypeScript finds it through the node_modules link and the package's "exports".)
  resolve: {
    alias: [{ find: /^edit-shared\/(.*)$/, replacement: fileURLToPath(new URL("../edit-shared/src/$1", import.meta.url)) }],
    dedupe: ["react", "react-dom", "@tauri-apps/api"],
  },
  clearScreen: false,
  server: { port: 1420, strictPort: true, fs: { allow: [".", "../edit-shared"] } },
  envPrefix: ["VITE_", "TAURI_"],
  build: { target: "es2022", outDir: "dist" },
});
