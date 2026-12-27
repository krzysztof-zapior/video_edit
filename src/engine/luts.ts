// The LUT loader is shared with SlideEdit (edit-shared). It reads .cube files through whatever
// the app gives it; VideoEdit gives it its backend here, so everything in this app imports
// the loader through this file.
import { setLutReader } from "edit-shared/engine/luts";
import { backend } from "../lib/backend";

setLutReader((path) => backend.readText(path));

export * from "edit-shared/engine/luts";
