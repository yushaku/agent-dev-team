"""Behavior checks for native HTML imports and the Markdown SVG export path."""
import importlib.util
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import parse_qs, unquote, urlsplit

sys.dont_write_bytecode = True
SCRIPTS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("archify_embed", SCRIPTS / "archify-embed.py")
embed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(embed)


class Frame(HTMLParser):
    def __init__(self, markup):
        super().__init__()
        self.iframe = None
        self.feed(markup)

    def handle_starttag(self, tag, attrs):
        if tag == "iframe":
            self.iframe = dict(attrs)


class EmbedTests(unittest.TestCase):
    def test_reference_diagram_matches_the_index_import(self):
        root = SCRIPTS.parents[2]
        path = root / "diagrams/team-overview.html"
        result = Frame(embed.frame(path.read_text(), path, root / "docs/index.html")).iframe
        self.assertEqual(result["src"], "../diagrams/team-overview.html?embed=1")
        self.assertEqual(result["style"], "--w: 1020; --h: 484")
        self.assertEqual(result["loading"], "lazy")
        self.assertEqual(result["height"], "760")
        self.assertEqual(result["title"], "Who hands work to whom")

    def test_toolbar_icons_do_not_supply_the_dimensions_and_urls_are_portable(self):
        artifact = '<svg viewBox="0 0 24 24"></svg><svg role="img" viewBox="8 4 1200.5 600.25"><title>Native title</title></svg>'
        with tempfile.TemporaryDirectory() as scratch:
            path = Path(scratch) / "diagrams" / "図 #1.html"
            doc = Path(scratch) / "docs" / "index.html"
            result = Frame(embed.frame(artifact, path, doc, 'A "quoted" diagram & text')).iframe
            parsed = urlsplit(result["src"])
            self.assertEqual(unquote(parsed.path), "../diagrams/図 #1.html")
            self.assertEqual(parse_qs(parsed.query), {"embed": ["1"]})
            self.assertEqual(result["style"], "--w: 1200.5; --h: 600.25")
            self.assertEqual(result["title"], 'A "quoted" diagram & text')

    def test_invalid_geometry_is_rejected(self):
        for viewbox in ["0 0 0 100", "0 0 -1 100", "0 0 nan 100", "0 0 100"]:
            with self.subTest(viewbox=viewbox), self.assertRaises(ValueError):
                embed.frame(f'<svg role="img" viewBox="{viewbox}"></svg>', "diagram.html")
        with self.assertRaises(ValueError):
            embed.frame('<svg viewBox="0 0 24 24"></svg>', "diagram.html")

    def test_markdown_svg_export_still_produces_an_isolated_image(self):
        artifact = '''<!doctype html><html><head><style id="archify-frappe">
        :root { --text: #c6d0f5; } .node { fill: var(--text); cursor: pointer; }
        </style></head><body><svg viewBox="0 0 24 24"><path d="M0 0"/></svg>
        <svg role="img" viewBox="0 0 600 300" aria-labelledby="title">
        <title id="title">Example</title><defs><marker id="arrow"><path d="M0 0"/></marker></defs>
        <g class="node" id="node" onclick="select()" role="button" tabindex="0">
        <title>Tooltip</title><rect width="20" height="20"/>
        <path marker-end="url(#arrow)"><animate attributeName="opacity"/></path></g>
        <script>viewer()</script>
        </svg></body></html>'''
        with tempfile.TemporaryDirectory() as scratch:
            path = Path(scratch) / "example.html"
            path.write_text(artifact)
            result = subprocess.run([sys.executable, str(SCRIPTS / "archify-svg.py"), str(path)], capture_output=True, text=True, check=True)
            from xml.etree import ElementTree
            image = ElementTree.fromstring(result.stdout)
            self.assertEqual(image.attrib["viewBox"], "0 0 600 300")
            ids = {element.attrib["id"] for element in image.iter() if "id" in element.attrib}
            self.assertIn("example-node", ids)
            self.assertEqual(image.attrib["aria-labelledby"], "example-title")
            ns = {"svg": "http://www.w3.org/2000/svg"}
            node = image.find(".//svg:g", ns)
            for attribute in ["onclick", "role", "tabindex"]:
                self.assertNotIn(attribute, node.attrib)
            path = node.find("svg:path", ns)
            self.assertEqual(path.attrib["marker-end"], "url(#example-arrow)")
            for tag in ["script", "animate", "title"]:
                self.assertIsNone(node.find(f".//svg:{tag}", ns))
            self.assertIsNone(image.find("svg:script", ns))
            css = image.find("svg:style", ns).text
            self.assertIn("fill: #c6d0f5", css)
            self.assertNotIn("var(", css)
            self.assertNotIn("cursor:", css)
            self.assertEqual(image.find("svg:rect", ns).attrib["fill"], "#303446")
            self.assertNotIn("<iframe", result.stdout)


if __name__ == "__main__":
    unittest.main()
