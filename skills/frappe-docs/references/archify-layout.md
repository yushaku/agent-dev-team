# Archify layout and delivery rules

- `deliver <type> <spec> <out.html>` takes positional arguments only; an unknown option exits without writing, so grep the changed label in the output after every deliver. `--repo-root` works for `architecture` only.
- Component `sources` need `meta.repository` (public GitHub URL plus 40-hex revision); for a private repo omit `sources` and name code paths in the doc.
- Lay nodes on a few fixed rows and columns, main path on the middle row left to right.
- Put externals in their own right column; never place a boundary-wrapped node there, since a boundary draws the bounding box of its wraps and swallows its neighbours. Validation does not catch it; flag this for the PO’s visual review.
- When two edges leave the same side of a hub, move one target to another side instead of adding `via` points.
- Keep the bottom row short; a lone node there adds a row of height.
- Keep the viewBox about 1200px wide (about 150px nodes, 40 to 60px gaps); widen a node before shortening a sublabel; give a labelled gap more width than its label.
- Keep `meta.title` under about 30 characters so it stays on one line.
- Name diagram files by subject without a project prefix; after a rename grep the repo for old links.
- Import native HTML with `?embed=1` inside `.frame`; link to `?present=1` in the figcaption. `scripts/archify-embed.py --doc <document.html>` derives the relative URL and viewBox dimensions, matching `docs/index.html`. Ship the referenced diagrams with the linked document, or use the skill's Single-file sharing export for Orca artifacts.
- One language per artifact; never swap labels at runtime. A translated spec is validated on its own, since label widths change.
- `deliver` writes a `<subject>.delivery.json` sidecar; the Frappe pass changes the bytes, so `check` fails with `delivery/provenance-mismatch` while it exists. Delete the sidecar before `check`; never commit it.
- `labelAt`, `labelDx`, `labelDy` or `via` on a connection disables Port Spread, so a pair of opposite edges between the same sides draws on one line. Leave both unpinned.
