#!/usr/bin/env python3
"""Package local Archify iframe imports into one shareable HTML document."""
import argparse
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit


class Tags(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.starts = [0]
        for line in text.splitlines(keepends=True):
            self.starts.append(self.starts[-1] + len(line))
        self.tags = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        line, column = self.getpos()
        start = self.starts[line - 1] + column
        self.tags.append((tag, dict(attrs), start, start + len(self.get_starttag_text())))


def opening(tag, attrs):
    return '<' + tag + ''.join(
        f' {name}' if value is None else f' {name}="{escape(value, quote=True)}"'
        for name, value in attrs.items()
    ) + '>'


def embedded(text):
    for tag, attrs, start, end in Tags(text).tags:
        if tag == 'html':
            attrs.pop('data-present', None)
            attrs['data-embed'] = 'true'
            return text[:start] + opening(tag, attrs) + text[end:]
    raise ValueError('Archify HTML must contain an html element')


def bundle(text, document):
    replacements = []
    for tag, attrs, start, end in Tags(text).tags:
        if tag != 'iframe' or 'src' not in attrs:
            continue
        source = attrs['src']
        url = urlsplit(source)
        if parse_qs(url.query).get('embed') != ['1']:
            continue
        if url.scheme or url.netloc or not url.path or url.path.startswith('/'):
            raise ValueError(f'Expected a relative local Archify path: {source}')
        diagram = (Path(document).resolve().parent / unquote(url.path)).resolve()
        attrs.pop('src')
        attrs['srcdoc'] = embedded(diagram.read_text(encoding='utf-8'))
        attrs['data-archify-source'] = source
        replacements.append((start, end, opening(tag, attrs)))
    for start, end, replacement in reversed(replacements):
        text = text[:start] + replacement + text[end:]
    if replacements:
        runtime = Path(__file__).with_name('archify-bundle-runtime.js').read_text(encoding='utf-8')
        script = '<script>\n' + runtime + '\n</script>\n'
        # Insert after the host's locale controller so translated caption links work too.
        end = text.lower().rfind('</body>')
        if end == -1:
            raise ValueError('Document must contain a closing body tag')
        text = text[:end] + script + text[end:]
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('document', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.document.resolve() == args.output.resolve():
        parser.error('Choose a separate output file; keep the linked source document')
    try:
        result = bundle(args.document.read_text(encoding='utf-8'), args.document)
    except (OSError, ValueError) as error:
        parser.exit(1, f'{error}\n')
    args.output.write_text(result, encoding='utf-8')


if __name__ == '__main__':
    main()
