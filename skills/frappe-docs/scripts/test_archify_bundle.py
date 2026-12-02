"""Behavior checks for single-file Archify delivery."""
import importlib.util
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
SCRIPTS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('archify_bundle', SCRIPTS / 'archify-bundle.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Elements(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.elements = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        self.elements.append((tag, dict(attrs)))

    def attrs(self, tag):
        return [attrs for name, attrs in self.elements if name == tag]


class BundleTests(unittest.TestCase):
    def test_native_diagrams_survive_without_sibling_files(self):
        diagram = (SCRIPTS.parents[2] / 'diagrams/team-overview.html').read_text()
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            source = root / '図 #1.html'
            source.write_text(diagram)
            document = '<html><body><p>Tiếng Việt 日本語</p>' + (
                '<iframe title="Architecture" loading="lazy" style="--w: 1020; --h: 484" '
                'src="%E5%9B%B3%20%231.html?embed=1"></iframe>'
            ) + '<a href="%E5%9B%B3%20%231.html?present=1">Open</a></body></html>'
            bundled = module.bundle(document, root / 'index.html')
            source.unlink()
            frame = Elements(bundled).attrs('iframe')[0]
            self.assertNotIn('src', frame)
            self.assertEqual(frame['title'], 'Architecture')
            self.assertEqual(frame['style'], '--w: 1020; --h: 484')
            self.assertEqual(frame['loading'], 'lazy')
            self.assertEqual(frame['data-archify-source'], '%E5%9B%B3%20%231.html?embed=1')
            restored = Elements(frame['srcdoc'])
            self.assertEqual(restored.attrs('html')[0]['data-embed'], 'true')
            self.assertEqual(restored.attrs('svg'), Elements(diagram).attrs('svg'))
            # Nested closing script tags stay inside srcdoc, preserving all native code.
            self.assertEqual(restored.attrs('script'), Elements(diagram).attrs('script'))
            self.assertIn('Tiếng Việt 日本語', bundled)
            self.assertEqual(len(Elements(bundled).attrs('script')), 1)

    def test_multiple_imports_and_rebundling_preserve_the_document(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            (root / 'diagram.html').write_text('<html data-present="true"><body>Content &amp; text</body></html>')
            document = '<html><body>' + '<iframe src="diagram.html?embed=1"></iframe>' * 2 + '</body></html>'
            bundled = module.bundle(document, root / 'index.html')
            frames = Elements(bundled).attrs('iframe')
            self.assertEqual(len(frames), 2)
            for frame in frames:
                attrs = Elements(frame['srcdoc']).attrs('html')[0]
                self.assertNotIn('data-present', attrs)
                self.assertEqual(attrs['data-embed'], 'true')
            self.assertEqual(module.bundle(bundled, root / 'index.html'), bundled)

    def test_missing_and_remote_diagrams_fail_before_output_is_written(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch)
            for source in ['missing.html?embed=1', 'https://example.com/diagram.html?embed=1']:
                document = root / 'index.html'
                output = root / 'share.html'
                document.write_text(f'<html><body><iframe src="{source}"></iframe></body></html>')
                result = subprocess.run([sys.executable, str(SCRIPTS / 'archify-bundle.py'), str(document), str(output)], capture_output=True)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(output.exists())

    def test_cli_keeps_the_authoring_document(self):
        with tempfile.TemporaryDirectory() as scratch:
            document = Path(scratch) / 'index.html'
            original = '<html><body>Original</body></html>'
            document.write_text(original)
            result = subprocess.run([sys.executable, str(SCRIPTS / 'archify-bundle.py'), str(document), str(document)], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(document.read_text(), original)


if __name__ == '__main__':
    unittest.main()
