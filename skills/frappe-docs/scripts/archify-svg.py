#!/usr/bin/env python3
"""Standalone SVG from an Archify render, for Markdown images.

Usage: archify-svg.py <subject>.html > <subject>.svg
Resolves dark Frappe colours, removes viewer interactions and prefixes SVG IDs.
"""
import os
import re
import sys

BASE = "#303446"

MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
SVG_TAGS = {"svg", "g", "rect", "path", "text", "tspan", "line", "polyline", "polygon",
            "circle", "ellipse", "marker", "pattern", "defs", "use", "title", "desc", "*"}
DROP_PROPS = re.compile(r"^(transition|animation|cursor|pointer-events|will-change|outline|"
                        r"user-select|-webkit-user-select|transform-box|transform-origin)")
VAR_SCOPES = {':root': 0, '[data-theme="dark"]': 1, '[data-preset="classic"]': 1,
              '[data-preset="classic"][data-theme="dark"]': 2}


def css_rules(css):
    """Top-level (selector, body) pairs; strings and comments aware."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    rules, i, n = [], 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        depth, k, quote = 1, j + 1, None
        while k < n and depth:
            ch = css[k]
            if quote:
                if ch == "\\":
                    k += 1
                elif ch == quote:
                    quote = None
            elif ch in "\"'":
                quote = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
            k += 1
        rules.append((css[i:j].strip(), css[j + 1:k - 1]))
        i = k
    return rules


def split_list(sel):
    return [s.strip() for s in re.split(r",(?![^\[\]()]*[\])])", sel) if s.strip()]


def decls(body):
    out = []
    for d in re.split(r";(?![^()]*\))", body):
        if ":" in d:
            prop, val = d.split(":", 1)
            out.append((prop.strip(), " ".join(val.split())))
    return out


def theme_vars(rules):
    found = []
    for order, (sel, body) in enumerate(rules):
        if sel.startswith("@"):
            continue
        ranks = [VAR_SCOPES[s] for s in split_list(sel) if s in VAR_SCOPES]
        if ranks:
            found.append((max(ranks), order, body))
    v = {}
    for _, _, body in sorted(found):
        for prop, val in decls(body):
            if prop.startswith("--"):
                v[prop] = val
    return v


def resolve(val, v, missing, depth=0):
    def sub(m):
        name, fb = m.group(1), m.group(2)
        if name in v:
            return resolve(v[name], v, missing, depth + 1)
        if fb is not None:
            return resolve(fb.strip(), v, missing, depth + 1)
        missing.add(name)
        return m.group(0)
    if depth > 10:
        return val
    return re.sub(r"var\((--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)", sub, val)


COMPOUND = r"(?:[a-z]+|\*)?(?:\.[\w-]+)*"
SEL_OK = re.compile(rf"^{COMPOUND}(?:\s*>\s*{COMPOUND}|\s+{COMPOUND})*$")


def keep_selector(sel, classes):
    """Plain element/class selector whose classes all occur in the SVG."""
    sel = re.sub(r'^(svg)?\[data-preset="classic"\]', lambda m: m.group(1) or "", sel).strip()
    if not sel or not SEL_OK.match(sel):
        return None
    used = re.findall(r"\.([\w-]+)", sel)
    tags = re.findall(r"(?:^|[\s>])([a-z]+|\*)", sel)
    if not used or any(c not in classes for c in used) or any(t not in SVG_TAGS for t in tags):
        return None
    return sel


def build_css(rules, classes, v):
    out, missing = [], set()
    for sel, body in rules:
        if sel.startswith("@"):
            continue
        sels = [s for s in (keep_selector(x, classes) for x in split_list(sel)) if s]
        if not sels:
            continue
        ds = [(p, resolve(val, v, missing)) for p, val in decls(body)
              if not p.startswith("--") and not DROP_PROPS.match(p)]
        if ds:
            out.append(", ".join(sels) + " { "
                       + " ".join(f"{p}: {val};" for p, val in ds) + " }")
    head = [
        f"svg {{ display: block; width: 100%; height: auto; max-width: none; "
        f"margin: 0; background: none; font-family: {MONO}; overflow: visible; }}",
    ]
    if missing:
        print("archify-svg: unresolved vars " + ", ".join(sorted(missing)), file=sys.stderr)
    return "\n".join(head + list(dict.fromkeys(out)))


ATTR = re.compile(r'\s([\w:.-]+)\s*=\s*("[^"]*"|\'[^\']*\')')


def clean_svg(svg, prefix):
    svg = re.sub(r"<!--.*?-->", "", svg, flags=re.S)
    svg = re.sub(r"<(script|style|foreignObject)\b.*?</\1>", "", svg, flags=re.S)
    svg = re.sub(r"<(animate\w*|set)\b[^>]*/>", "", svg)
    svg = re.sub(r"<(animate\w*|set)\b.*?</\1>", "", svg, flags=re.S)
    # node tooltips: <title> not directly under the root (root title/desc come first)
    root_end = svg.index(">") + 1
    body = svg[root_end:]
    keep = re.match(r"(\s*(?:<title\b.*?</title>\s*)?(?:<desc\b.*?</desc>\s*)?)", body, re.S).group(1)
    body = keep + re.sub(r"\s*<title\b.*?</title>", "", body[len(keep):], flags=re.S)
    svg = svg[:root_end] + body

    ids = sorted(set(re.findall(r'\sid="([^"]+)"', svg)), key=len, reverse=True)
    idmap = {i: f"{prefix}-{i}" for i in ids}

    root = [True]

    def fix_tag(m):
        name, attrs, close = m.group(1), m.group(2), m.group(3)
        is_root = name == "svg" and root[0]
        if is_root:
            root[0] = False
        kept = []
        for a, raw in ATTR.findall(attrs):
            val = raw[1:-1]
            low = a.lower()
            if low.startswith("data-") or low.startswith("on") or low in ("tabindex", "focusable"):
                continue
            if low == "role" and not is_root:
                continue
            if low.startswith("aria-") and low != "aria-hidden" and not is_root:
                continue
            if low == "class":
                val = " ".join(c for c in val.split() if c)
            if low == "id":
                val = idmap.get(val, val)
            elif low in ("href", "xlink:href") and val.startswith("#"):
                val = "#" + idmap.get(val[1:], val[1:])
            elif low in ("aria-labelledby", "aria-describedby"):
                val = " ".join(idmap.get(t, t) for t in val.split())
            if "url(#" in val:
                val = re.sub(r"url\(#([^)]+)\)", lambda u: f"url(#{idmap.get(u.group(1), u.group(1))})", val)
            if low == "style":
                val = "; ".join(f"{p}: {x}" for p, x in decls(val) if not DROP_PROPS.match(p))
                if not val:
                    continue
            q = "'" if '"' in val else '"'
            kept.append(f" {a}={q}{val}{q}")
        return f"<{name}{''.join(kept)}{close}>"

    svg = re.sub(r"<([a-zA-Z][\w:-]*)((?:\s+[\w:.-]+\s*=\s*(?:\"[^\"]*\"|'[^']*'))*)\s*(/?)>",
                 fix_tag, svg)
    svg = re.sub(r">\s*\n\s*", ">\n", svg)
    return re.sub(r"\n{2,}", "\n", svg)


def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s if s[:1].isalpha() else f"d-{s}"


def extract(text, path):
    match = re.search(r'<svg\b[^>]*\brole="img"[^>]*>.*?</svg>', text, re.S)
    if not match:
        raise ValueError(f"{path}: no diagram SVG (role=img) found")
    if 'id="archify-frappe"' not in text:
        print(f"archify-svg: {path} has no archify-frappe block; run archify-frappe.py first",
              file=sys.stderr)
    ident = slug(os.path.splitext(os.path.basename(path))[0])
    svg = clean_svg(match.group(0), ident)
    css = "\n".join(re.findall(r"<style\b[^>]*>(.*?)</style>", text[:match.start()], re.S))
    rules = css_rules(css)
    classes = {c for value in re.findall(r'\sclass="([^"]*)"', svg) for c in value.split()}
    style = build_css(rules, classes, theme_vars(rules))
    viewbox = re.search(r'viewBox="([\d.\s-]+)"', svg)
    if not viewbox:
        raise ValueError(f"{path}: no SVG viewBox found")
    vb = viewbox.group(1).split()
    width, height = [float(value) for value in vb][2:]
    root = re.match(r"<svg\b[^>]*>", svg).group(0)
    sized = root[:-1].rstrip("/") + f' width="{round(width)}" height="{round(height)}">'
    sized = sized.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    bg = '<rect x="%s" y="%s" width="%s" height="%s" rx="12" fill="%s"/>' % (vb[0], vb[1], vb[2], vb[3], BASE)
    return svg.replace(root, sized + f"\n<style>\n{style}\n</style>" + bg, 1)


def main(path):
    with open(path, encoding="utf-8") as artifact:
        text = artifact.read()
    out = extract(text, path)
    sys.stdout.write('<?xml version="1.0" encoding="UTF-8"?>\n' + out + "\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
