# Documentation policy

- **Glossary** (`matt.glossary`) and **ADRs** (`matt.adr`) are written through `grill-with-docs` / `domain-modeling` and follow their formats. An accepted ADR is never edited except its Status line; a changed decision gets a new ADR.
- **Spec and tickets** live in `.team/<feature>/` (local), in `to-spec` / `to-tickets` format, using glossary terms. Changing a business rule is the PO's decision.
- `AGENTS.md` and `CLAUDE.md` are the PO's; agents read them, never edit them.
- The Builder updates the docs its change makes wrong. Write facts the reader cannot get from the code; delete the rest.
- Diagrams go through `frappe-docs` / `archify`; HTML is rendered from its source, never hand-edited.
- `docs.site: pages`: copy `templates/pages.yml` to `.github/workflows/pages.yml`; the PO enables Pages.
