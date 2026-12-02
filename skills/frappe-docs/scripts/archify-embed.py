#!/usr/bin/env python3
"""Embed native Archify HTML in a responsive iframe, as in docs/index.html.

Usage: python3 archify-embed.py <diagram.html> [--doc document.html] [--title text]

Dimensions come from the diagram SVG's viewBox. --doc makes the URL relative
to the document; otherwise the document and diagram are assumed to be siblings.
Add the frame to figure.diagram with a caption linking to ?present=1.
"""
import argparse
import html
from html.parser import HTMLParser
import math
import os
from pathlib import Path
import sys
from urllib.parse import quote


class Diagram(HTMLParser):
    def __init__(self):
        super().__init__()
        self.viewbox = None
        self.title = []
        self.in_diagram = False
        self.in_title = False
        self.title_found = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "svg" and attrs.get("role") == "img" and "viewbox" in attrs and self.viewbox is None:
            self.viewbox = [float(value) for value in attrs["viewbox"].replace(",", " ").split()]
            self.in_diagram = True
        if self.in_diagram and tag == "title" and not self.title_found:
            self.in_title = True
            self.title_found = True

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag == "svg":
            self.in_diagram = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)


def frame(text, path, doc=None, title=None):
    diagram = Diagram()
    diagram.feed(text)
    vb = diagram.viewbox
    if vb is None or len(vb) != 4 or not all(math.isfinite(value) for value in vb) or min(vb[2:]) <= 0:
        raise ValueError(f"{path}: no valid diagram SVG viewBox (role=img)")
    path = Path(path).resolve()
    directory = Path(doc).resolve().parent if doc else path.parent
    src = quote(Path(os.path.relpath(path, directory)).as_posix(), safe="/") + "?embed=1"
    label = title or "".join(diagram.title).strip() or path.stem
    return ('<div class="frame">\n'
            f'  <iframe src="{html.escape(src, quote=True)}" title="{html.escape(label, quote=True)}" '
            f'loading="lazy" height="760" style="--w: {vb[2]:g}; --h: {vb[3]:g}"></iframe>\n'
            '</div>\n')


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path")
    parser.add_argument("--doc")
    parser.add_argument("--title")
    args = parser.parse_args(argv)
    path = args.path
    with open(path, encoding="utf-8") as f:
        text = f.read()
    sys.stdout.write(frame(text, path, args.doc, args.title))


if __name__ == "__main__":
    main(sys.argv[1:])
