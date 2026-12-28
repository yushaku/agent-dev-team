# Single-file sharing

For an Orca artifact or any delivery that accepts one HTML file only.

- After the document and diagrams are final: `python3 $F/scripts/archify-bundle.py <document.html> <document.share.html>` (`F=~/.agents/skills/frappe-docs`). Deliver the `.share.html`; keep the linked original and diagram sources for editing.
- The exporter inlines `?embed=1` iframe imports as `srcdoc`; `?present=1` caption links open the diagram in a full-viewport dialog. The input's own CSS, JS and images must already be inline.
- The host must allow JavaScript and `iframe srcdoc`. Rendering in the browser or Orca stays pending PO review.
- Rebuild the share copy after any change to the document or a diagram.
