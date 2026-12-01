/* Page entry: the page only runs as Orca's HTML panel. orca-panel.js boots the dashboard (data from the worker, a status bar, tabs). */
import { initSheet } from "./sheet.js";

document.documentElement.classList.add("js", "orca");
initSheet(); /* the skill side panel: its fetch goes through the worker (orca-panel.js) */
await import("./orca-panel.js");
