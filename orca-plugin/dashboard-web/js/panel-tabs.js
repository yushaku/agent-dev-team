// The panel's tab list and the remembered tab, apart from the boot script so a test can drive them with stubs.
export const VIEWS = [
  ["tk-tong-quan", "Overview"],
  ["tk-theo-repo", "Tasks"],
  ["tk-agents-tools", "Agents tools"],
  ["tk-cli-tools", "CLI tools"],
];
export const TAB_KEY = "team-dashboard-plugin:tab";

/** The last chosen tab, or the first one when nothing valid is stored (storage may be missing or throw). */
export function savedTab(storage) {
  try {
    const saved = storage.getItem(TAB_KEY);
    if (VIEWS.some(([id]) => id === saved)) {
      return saved;
    }
  } catch {
    /* Storage or layout access is optional; keep the in-memory defaults. */
  }
  return VIEWS[0][0];
}

/** Clicking a tab button marks it, remembers it and shows its view. `tab.current` is the tab on screen. */
export function wireTabs(buttons, storage, show) {
  const tab = { current: savedTab(storage) };
  const mark = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === tab.current)));
  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      tab.current = b.dataset.tab;
      try {
        storage.setItem(TAB_KEY, tab.current);
      } catch {
        /* Storage or layout access is optional; keep the in-memory defaults. */
      }
      mark();
      show(tab.current);
    }),
  );
  mark();
  return tab;
}
