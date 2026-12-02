---
name: frappe-docs
description: "Use when writing a system doc or diagram. Fills the Frappe tabbed HTML template; every diagram goes through archify."
---

# Frappe docs

## System docs router

- Copy `assets/template.html` for every system doc; use one topic per tab.
- Diagrams: see Diagrams. Use the `archify` skill.
- For plan, rollout and migration tabs, keep every source commitment, owner, dependency and order; separate decisions, assumptions and open questions. Use Frappe components, not custom styling.

## Build contract

- Copy `assets/template.html` next to the target, rename it and fill it; do not start from a blank file.
- Author an offline document with inline CSS and JS plus its native Archify HTML files. Use relative diagram URLs; no CDN, web fonts or external images. For Orca artifacts or any delivery that accepts only one HTML, follow Single-file sharing below.
- Keep template CSS and JS unchanged; add content, not styles.
- Do not invent colours, font sizes, spacing, radii or shadows; use template tokens only.
- Delete unused example tabs and components; leave no placeholder copy.
- PO owns browser and visual checks: tabs, console errors, page-level horizontal scroll and diagram layout at 1280px and 390px. Agents run automated validation, deliver the artifact link and mark browser/visual checks as pending PO review; use a browser only when the PO asks.

## Token use

- `overlay0` is never text. `overlay1` and `overlay2` are archify-only.
- Never put `subtext0` or accent text on `surface0` below 18px.
- Use one meaning per colour across the doc; within a diagram, a colour means its tier only.
- Unused colours: `sapphire`, `teal`. Reserved colours: `maroon`, `flamingo`, `rosewater`.
- Use only weights 400 and 600; no italics for emphasis.
- Use one h1 for the doc title in the top bar. Each tab starts with h2; sections use h3; do not skip heading levels.
- Headings use sentence case. Put identifiers, paths, env vars and endpoints in `code`.
- Use `gap` on flex/grid; do not set margins on components.

## Template components

- Callout: `.callout` plus `info`, `warn`, `risk` or `decision`; one bold label and one or two sentences.
- Table: inside `.table-wrap`, with a `subtext0` header and at most 6 columns.
- Code: `figure.code` with a `subtext0` filename caption and `pre` on crust.
- Key-value list: `dl.kv`, with `dt` in `subtext0` and `dd` in `text`.
- Status chip: `.chip` plus `ok`, `warn`, `risk`, `info`, `decision` or `neutral`; include a text label.
- Diagram frame: `figure.diagram` containing `.frame` with a native Archify iframe and a figcaption with a full-screen link, as in `docs/index.html`.
- Steps: `ol.steps`, one actor and action per step.
- Decision card: `article.decision` with id, title, chip, Context, Decision and Consequences.
- Parallel cards: `.grid` of `.card` for 2 to 4 items.

## Diagrams

- Make every diagram with archify; never hand-draw SVG, use another diagram tool or an inline renderer.
- Choose type by question: `architecture` for components and calls, `sequence` for one scenario in time, `workflow` for a process with branches and owners, `dataflow` for pipelines or lineage, `lifecycle` for states and retries. With no branches and fewer than 6 steps, use `ol.steps`.
- Node type sets tier colour: `frontend` client, `cloud` and `security` edge, `backend` service, `messagebus` async, `database` data, `external` external. Use the same type for a component in every diagram.
- Omit `meta.visual_preset` (only `classic` gets the Frappe pass); set `meta.locale` to the document's language (`en` by default); keep `<subject>.<type>.json` beside the doc.
- Pipeline (`A=~/.agents/skills/archify`, `F=~/.agents/skills/frappe-docs`): finalize the diagram following the installed archify skill, then run `python3 $F/scripts/archify-frappe.py <subject>.html` and `node $A/bin/archify.mjs check <subject>.html`. Generate the frame with `python3 $F/scripts/archify-embed.py <subject>.html --doc <document.html> --title "<accessible diagram title>"` in scratch. Re-run the Frappe pass and frame generation after re-rendering.
- Before placing nodes or running deliver, read `references/archify-layout.md` for grid, width budget, CLI and `sources` rules.
- Markdown image (README, GitHub), only when a markdown page embeds the diagram: `python3 $F/scripts/archify-svg.py <subject>.html > <subject>.svg` after the check; rerun it with every render.
- HTML imports use the native file with `?embed=1`; the figcaption links to the same relative file with `?present=1`, labelled in the document's language. Keep the native viewer and its interaction inside the iframe rather than copying its SVG, styles or scripts into the host.
- Paste the generated `.frame` inside `figure.diagram`. It uses `loading="lazy"`, an accessible `title`, a `height="760"` fallback and `--w`/`--h` from the diagram's actual SVG viewBox. The template's container-width formula includes Archify's 8px padding on each side, matching `docs/index.html`; regenerate dimensions whenever the diagram changes.
- Each iframe isolates its diagram's IDs and CSS. Keep the source HTML at its linked path and use the native diagram's legend; the host caption names the question the diagram answers.
- `archify-svg.py` extracts standalone SVG directly for Markdown images; `archify-embed.py` only generates native HTML iframe imports.
- Split when archify validation asks or above about 12 primary nodes; use one diagram per question.

## Single-file sharing

- For an Orca artifact, generate a separate bundled copy after the document and diagrams are final: `python3 $F/scripts/archify-bundle.py <document.html> <document.share.html>` (`F=~/.agents/skills/frappe-docs`). Deliver the `.share.html` file; keep the linked original and diagram sources for editing.
- The exporter replaces local `?embed=1` iframe imports with escaped `srcdoc` HTML and enables native embed mode before the diagram scripts run. Each diagram keeps its own styles, scripts and interactions inside its iframe.
- Caption links to `?present=1`, including translated captions, open the embedded diagram in a full-viewport dialog with native presentation mode, a close button and Escape support. Sharing needs no sibling diagram files or new browser window.
- The input document's CSS, JS and images must already be inline; this exporter packages Archify imports, not arbitrary website assets. The host must allow JavaScript and `iframe srcdoc`; browser and Orca artifact rendering remain pending PO review unless requested.
- Rebuild the share copy after any source document or diagram change. Check import and bundling logic with `python3 -m unittest discover -s "$F/scripts" -p 'test_archify_*.py'`, and presentation interactions with `node --test "$F/scripts/archify-bundle-runtime.test.mjs"`.

## Content

- Every tab opens with a 2 to 3 line `p.lead`; prefer bullets over prose and keep paragraphs to 3 sentences max.
- No emoji or decorative icons; name real components, owners and numbers.

## Languages

- The template includes English, Vietnamese and Japanese. Set `html[lang]` and the visible HTML to the document's default language; keep only the languages requested for the finished doc.
- For multiple languages, mark content blocks with `data-i18n` keys and accessibility labels with `data-i18n-aria-label`. Put complete authored translations in the inline `#doc-translations` JSON, keyed by locale, and list those locales in `#doc-language` using their native names.
- Translate headings, navigation, captions, status labels and prose. Preserve element IDs, link targets, code examples and technical identifiers. Embedded SVG labels use the default language; localize them through archify when translated diagrams are requested.
- Keep translation keys on separate blocks; a translated block must not contain another translated block. Translation values may contain the block's own trusted inline HTML.
- The selector remembers the language per file, updates the document language and title, and keeps the active tab and heading links. Missing entries fall back to the original HTML; without JavaScript, the default language remains readable.

## Layout

- Use 4 to 8 tabs in this default order: Overview, Context, Components, Data, Flows, Decisions, Risks, Glossary; Overview is first.
- `#tab-id` opens a tab; `#heading-id` opens its tab and scrolls to the heading.
- Arrow Left/Right, Home and End move between tabs; remember the last tab per file.
- The tab bar scrolls horizontally; without JS and in print, render every panel.
- The sticky top bar contains the doc title and metadata ordered as updated date, language selector (for multilingual docs), then status chip; the tab bar sits below it.

## Accessibility

- Focus rings on interactive elements; ARIA `role=tablist/tab/tabpanel`, `aria-selected`, `aria-controls` and roving `tabindex`; reduced motion disables transitions and smooth scroll.
- Set `lang` and one h1; use `header`, `nav` and `main` landmarks.
- Text tokens on base, mantle and crust pass AA; meaning is never by colour alone.

## Surfaces

- Separate by space first, tone second, hairline last; no shadows, gradients or blur.
- Never combine border, background and shadow; do not nest bordered boxes.
- Tables have no outer box, vertical lines or zebra stripes; callouts get a left rule.
- Diagram nodes use a full tier-colour border.

## Typography

- Prose uses its parent's available width; table numbers use `tabular-nums`; card titles use fs-4 and weight 600.
