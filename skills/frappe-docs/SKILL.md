---
name: frappe-docs
description: "Use when writing a system doc or diagram. Fills the Frappe tabbed HTML template; every diagram goes through archify."
---

# Frappe docs

Copy `assets/template.html` next to the target, rename it and fill it. The template already carries the styles, tabs, keyboard, accessibility, print and language selector; you add content.

## Build

- One topic per tab, 4 to 8 tabs in this order: Overview, Context, Components, Data, Flows, Decisions, Risks, Glossary. Delete unused example tabs and components; every line left is real content.
- Offline: CSS and JS inline, diagrams as relative links to their native Archify HTML files, every asset local.
- Style through template tokens and components only; the template's CSS and JS stay as shipped.
- Plan, rollout and migration tabs keep every source commitment, owner, dependency and order, with decisions, assumptions and open questions in separate blocks.
- Multilingual doc: `references/i18n.md`. One-file delivery (Orca artifact): `references/sharing.md`.
- The PO owns browser and visual checks (tabs, console errors, horizontal scroll, diagrams at 1280px and 390px). Run the automated checks, deliver the link, and list the visual checks as pending PO review; open a browser when the PO asks.

## Writing

- One h1 (doc title, in the top bar); each tab starts with h2, sections h3, levels in order. Sentence case headings.
- Every tab opens with a 2 to 3 line `p.lead`. Bullets over prose, paragraphs of 3 sentences at most.
- Name real components, owners and numbers; plain text, no emoji or decorative icons.
- Identifiers, paths, env vars and endpoints in `code`.
- Colour: one meaning per colour across the doc, always paired with a text label. `overlay0-2` are for diagrams, `sapphire` and `teal` stay unused, `maroon`, `flamingo` and `rosewater` are reserved. Text under 18px on `surface0` stays off `subtext0` and accent colours (contrast).
- Weights 400 and 600 only; emphasis through weight.

## Components

- Callout: `.callout` + `info|warn|risk|decision`; one bold label and one or two sentences.
- Table: inside `.table-wrap`, at most 6 columns.
- Code: `figure.code` with a filename caption.
- Key-value: `dl.kv`.
- Status chip: `.chip` + `ok|warn|risk|info|decision|neutral`, with a text label.
- Steps: `ol.steps`, one actor and action per step.
- Decision card: `article.decision` with id, title, chip, Context, Decision and Consequences.
- Parallel cards: `.grid` of `.card`, 2 to 4 items.
- Diagram: `figure.diagram` holding the generated `.frame` (below).

## Diagrams

Every diagram is an archify render.

- Type by question: `architecture` for components and calls, `sequence` for one scenario in time, `workflow` for a process with branches and owners, `dataflow` for pipelines or lineage, `lifecycle` for states and retries. No branches and under 6 steps: `ol.steps` instead.
- Node type sets the tier colour: `frontend` client, `cloud` and `security` edge, `backend` service, `messagebus` async, `database` data, `external` external. A component keeps its type in every diagram.
- One diagram per question; split above about 12 primary nodes or when archify validation asks.
- `meta.locale` = the doc's language; leave `meta.visual_preset` unset. Keep `<subject>.<type>.json` beside the doc.
- Before placing nodes or running deliver, read `references/archify-layout.md` (grid, width budget, CLI, `sources`).

Pipeline (`A=~/.agents/skills/archify`, `F=~/.agents/skills/frappe-docs`), rerun from step 2 after every re-render:

1. Finalize the diagram following the archify skill.
2. `python3 $F/scripts/archify-frappe.py <subject>.html`, then `node $A/bin/archify.mjs check <subject>.html`.
3. `python3 $F/scripts/archify-embed.py <subject>.html --doc <document.html> --title "<accessible title>"`; paste the printed `.frame` into `figure.diagram`. Its figcaption names the question the diagram answers and links `?present=1` in the doc's language.
4. Only when a Markdown page (README) shows the diagram: `python3 $F/scripts/archify-svg.py <subject>.html > <subject>.svg`.
