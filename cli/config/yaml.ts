// YAML subset used by .team/config.yaml: block maps and lists, "- key: v" list items, flow [..] and
// {..}, quoted/plain scalars, comments. Anchors, aliases, tags and block scalars are refused with their line.

type Line = { n: number; ind: number; t: string };
type Cursor = { lines: Line[]; i: number };

const fail = (n: number, what: string): never => {
  throw new Error(`line ${String(n)}: ${what}`);
};
const isQuote = (c: string) => c === '"' || c === "'";

/** Calls `visit` for every character outside quotes until it returns true; returns that index or -1. */
function scan(s: string, visit: (c: string, i: number) => boolean) {
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (quote === '"' && c === '\\') {
      i++; // an escaped character never ends a double-quoted scalar
    } else if (quote) {
      quote = c === quote ? '' : quote;
    } else if (isQuote(c)) {
      quote = c;
    } else if (visit(c, i)) {
      return i;
    }
  }
  return -1;
}

const stripComment = (line: string) => {
  const at = scan(line, (c, i) => c === '#' && (i === 0 || /\s/.test(line.charAt(i - 1))));
  return at === -1 ? line : line.slice(0, at);
};
const keyAt = (t: string) => scan(t, (c, i) => c === ':' && (i === t.length - 1 || t[i + 1] === ' '));
const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

function splitFlow(s: string) {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  scan(s, (c, i) => {
    if ('[{'.includes(c)) {
      depth++;
    } else if (']}'.includes(c)) {
      depth--;
    } else if (c === ',' && depth === 0) {
      parts.push(s.slice(from, i));
      from = i + 1;
    }
    return false;
  });
  const last = s.slice(from);
  return last.trim() ? [...parts, last] : parts;
}

function key(text: string, n: number) {
  return /^[&*!]/.test(text) ? fail(n, `unsupported YAML: ${text}`) : unquote(text);
}

function flowMap(s: string, n: number) {
  return Object.fromEntries(
    splitFlow(s).map((part) => {
      const t = part.trim();
      const k = keyAt(t);
      return k === -1 ? fail(n, `bad flow map entry: ${t}`) : [key(t.slice(0, k), n), scalar(t.slice(k + 1), n)];
    }),
  );
}

const words = new Map<string, boolean | null>([
  ['', null],
  ['null', null],
  ['~', null],
  ['true', true],
  ['false', false],
]);

function scalar(raw: string, n: number): unknown {
  const s = raw.trim();
  if (s.startsWith('[') && s.endsWith(']')) {
    return splitFlow(s.slice(1, -1)).map((part) => scalar(part, n));
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    return flowMap(s.slice(1, -1), n);
  }
  if (/^(".*"|'.*')$/.test(s)) {
    return s.slice(1, -1);
  }
  const word = words.get(s);
  if (word !== undefined) {
    return word;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return Number(s);
  }
  return /^[|>&*!]/.test(s) ? fail(n, `unsupported YAML: ${s}`) : s;
}

const isItem = (t: string) => t === '-' || t.startsWith('- ');

/** The line under the cursor when it belongs to the block at `ind`. */
function peek(c: Cursor, ind: number, item: boolean) {
  const line = c.lines.at(c.i);
  return line?.ind === ind && isItem(line.t) === item ? line : undefined;
}

function list(c: Cursor, ind: number) {
  const out: unknown[] = [];
  for (let line = peek(c, ind, true); line; line = peek(c, ind, true)) {
    const rest = line.t.slice(1).trim();
    if (!rest) {
      c.i++;
      const next = c.lines.at(c.i);
      out.push(next && next.ind > ind ? block(c, next.ind) : null);
    } else if (keyAt(rest) > 0 && !/^[[{]/.test(rest)) {
      c.lines[c.i] = { n: line.n, ind: ind + 2, t: rest };
      out.push(block(c, ind + 2));
    } else {
      out.push(scalar(rest, line.n));
      c.i++;
    }
  }
  return out;
}

function child(c: Cursor, ind: number) {
  const next = c.lines.at(c.i);
  return next && (next.ind > ind || (next.ind === ind && isItem(next.t))) ? block(c, next.ind) : null;
}

function map(c: Cursor, ind: number) {
  const out: [string, unknown][] = [];
  for (let line = peek(c, ind, false); line; line = peek(c, ind, false)) {
    const { t, n } = line;
    const k = keyAt(t);
    if (k === -1) {
      fail(n, 'expected "key: value"');
    }
    const value = t.slice(k + 1).trim();
    c.i++;
    out.push([key(t.slice(0, k), n), value ? scalar(value, n) : child(c, ind)]);
  }
  const next = c.lines.at(c.i);
  if (next && next.ind > ind) {
    fail(next.n, 'unexpected indentation');
  }
  return Object.fromEntries(out);
}

function block(c: Cursor, ind: number): unknown {
  return isItem(c.lines.at(c.i)?.t ?? '') ? list(c, ind) : map(c, ind);
}

export function parseYaml(source: string): unknown {
  const lines = source.split(/\r?\n/).flatMap((text, index) => {
    const raw = stripComment(text).trimEnd();
    const t = raw.trim();
    if (!t || t === '---') {
      return [];
    }
    return /^\s*\t/.test(raw) ? fail(index + 1, 'tab indentation') : [{ n: index + 1, ind: raw.length - raw.trimStart().length, t }];
  });
  const cursor = { lines, i: 0 };
  const first = lines.at(0);
  const out = first ? block(cursor, first.ind) : {};
  const rest = lines.at(cursor.i);
  return rest ? fail(rest.n, 'unexpected indentation') : out;
}
