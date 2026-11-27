# UI & UX

Skills: `web-design-guidelines` (interface guideline audit), `accessibility` (WCAG 2.2), `break-ui` (worst-case data); `webapp-testing` or `orca-cli` to drive and screenshot the app.

- **States:** empty, loading, error, partial, long text, populated, no permission.
- **Worst case:** long names, unbreakable strings, emoji, non-Latin text, huge counts, missing optional fields.
- **Viewports:** 375, 768 and 1280 px wide; nothing overflows, overlaps or hides an action.
- **Keyboard:** every action reachable by Tab, visible focus, Escape closes overlays, focus returns after dialogs.
- **Access:** labels on inputs and icon buttons, contrast 4.5:1 for text, errors announced and tied to their field.
- **Feedback:** each action shows progress and result; error messages say what to do next; destructive actions confirm or undo.
- **Consistency:** design tokens and existing components; copy matches the product's terms.

Evidence: screenshots per state and viewport in `.team/<feature>/qc/shots/`.
