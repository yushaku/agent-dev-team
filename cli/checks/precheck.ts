// The mechanical part of a review, read-only: "must:" lines are Must fix by rule, "look:" lines need judgment.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { Refusal } from '../config/refusal.ts';
import { commitOf, dirtyOf, gitIn, shortOf } from '../state/repo.ts';

const TEST_FILE = /(^|\/)(tests?|__tests__|spec|e2e)\/|[._-](test|spec)\.[A-Za-z]+$|(^|\/)test_[^/]*\.py$|_test\.(go|py|rb)$/;
const CHECK_CONFIG = new RegExp(
  [
    String.raw`(^|/)(package\.json|Makefile|tsconfig[^/]*\.json|biome\.jsonc?|\.?eslint[^/]*|\.prettier[^/]*|(vitest|vite|jest|playwright|knip)\.config\.[a-z]+|pyproject\.toml|\.gitleaks[^/]*|\.pre-commit-config\.yaml|lefthook\.ya?ml)$`,
    String.raw`(^|/)(\.github/workflows|\.husky)/`,
  ].join('|'),
);
// The bypass markers this looks for, split as in scripts/check-loosening.mjs, whose scan reads this file too.
const LOOSENED = new RegExp(
  [
    String.raw`(^|[^A-Za-z_])(it|test|describe|suite|t)\.(only|skip|todo|Skip)[(.]`,
    String.raw`(^|[^A-Za-z_])(xit|xdescribe|fdescribe|fit)\(`,
    '(skip|only|todo): *true',
    'eslint' + '-disable|@ts-(ignore|nocheck|expect-error)|NO' + 'SONAR|biome-ignore|--no' + '-verify',
    String.raw`# *type: *ignore|# *noqa|pytest\.mark\.(skip|xfail)|@(Disabled|Ignore)|#\[ignore`,
  ].join('|'),
);
const ASSERTION = /assert|expect *\(|[^a-z]check "|should[.(]/;
const SQUASH = /^[0-9a-f]+ (wip|fixup!|squash!|tmp|temp)([^a-z]|$)/i;
const LARGE_BYTES = 1 << 20;
const SHOWN = 20;
const NAMES = '--name-only';

const rows = (text: string) => text.split('\n').filter((line) => line !== '');
const listed = (kind: string, label: string, items: string[]) => items.slice(0, SHOWN).map((item) => `${kind}: ${label}: ${item}`);

type Line = { file: string; line: number; sign: string; text: string };

/** The added and removed lines of a -U0 diff; `line` is the number in the new file. */
function changedLines(diff: string) {
  const found: Line[] = [];
  let file = '';
  let line = 0;
  let header = false;
  for (const row of diff.split('\n')) {
    const hunk = /^@@ \S+ \+(\d+)/.exec(row);
    if (row.startsWith('diff --git ')) {
      header = true;
    } else if (header && row.startsWith('+++ ')) {
      file = row.slice('+++ b/'.length).replace(/\t$/, '');
    } else if (hunk) {
      header = false;
      line = Number(hunk[1]);
    } else if (!header && /^[+-]/.test(row)) {
      found.push({ file, line, sign: row.charAt(0), text: row.slice(1) });
      line += row.startsWith('+') ? 1 : 0;
    }
  }
  return found;
}

function secrets(cwd: string, range: string) {
  const args = ['git', '--no-banner', '--redact', '--no-color', '-v', '--exit-code', '9', `--log-opts=${range}`, '.'];
  const r = spawnSync('gitleaks', args, { cwd, encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.error && 'code' in r.error && r.error.code === 'ENOENT') {
    return ['skip: gitleaks not installed, no secret scan'];
  }
  if (r.status === 0) {
    return [];
  }
  if (r.status !== 9) {
    return [`look: gitleaks could not run (exit ${String(r.status)})`];
  }
  const found = new Set<string>();
  let file = '';
  for (const row of `${r.stdout}\n${r.stderr}`.split('\n')) {
    const [, key, value = ''] = /^(File|Line):(.*)$/.exec(row) ?? [];
    if (key === 'File') {
      file = value.trim();
    } else if (key === 'Line') {
      found.add(`${file}:${value.trim()}`);
    }
  }
  return listed('must', 'possible secret', [...found].toSorted());
}

/** Test files that lost assertions; a deleted one is reported as deleted. */
function fewerAssertions(changed: Line[], names: string[], deleted: string[]) {
  return names
    .filter((name) => TEST_FILE.test(name) && !deleted.includes(name))
    .flatMap((name) => {
      const count = (sign: string) => changed.filter((l) => l.file === name && l.sign === sign && ASSERTION.test(sign + l.text)).length;
      const removed = count('-');
      const added = count('+');
      return removed > added ? [`look: fewer assertions: ${name} (-${String(removed)} +${String(added)})`] : [];
    });
}

function largeFiles(cwd: string, at: string, names: string[]) {
  const changed = new Set(names);
  return rows(gitIn(cwd, 'ls-tree', '-r', '-l', at).stdout).flatMap((row) => {
    const [, size = '0', name = ''] = /^\S+ \S+ \S+ +(\d+)\t(.*)$/.exec(row) ?? [];
    return changed.has(name) && Number(size) > LARGE_BYTES ? [`look: large file: ${name} (${String(Math.floor(Number(size) / 1024))} KB)`] : [];
  });
}

function conflicts(cwd: string, branch: string, at: string) {
  if (!commitOf(cwd, branch)) {
    return [];
  }
  const merged = gitIn(cwd, 'merge-tree', '--write-tree', NAMES, '--no-messages', branch, at);
  return merged.status === 1 ? listed('look', `conflicts with ${branch}`, rows(merged.stdout).slice(1)) : [];
}

function inspect(cwd: string, base: string, branch: string, at: string) {
  const git = (...args: string[]) => gitIn(cwd, ...args).stdout;
  const diff = (...args: string[]) => git('diff', ...args, from, at);
  const from = git('merge-base', base, at).trim();
  if (!from) {
    return [`must: no merge base between ${base} and ${at}`];
  }
  const commits = `${from}..${at}`;
  const names = rows(diff(NAMES));
  const range = `range: ${base}...${shortOf(cwd, at, 7)}, ${git('rev-list', '--count', commits).trim()} commit(s),${diff('--shortstat').trimEnd()}`;
  if (names.length === 0) {
    return [range, 'must: no changes in the range'];
  }
  const changed = changedLines(diff('-U0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/'));
  const added = changed.filter((l) => l.sign === '+').map((l) => ({ ...l, text: l.text.slice(0, 160) }));
  const markers = added.filter((l) => /^(<{7}|>{7}) /.test(l.text)).map((l) => `${l.file}:${String(l.line)}`);
  const instructions = names.filter((name) => /(^|\/)(AGENTS|CLAUDE)\.md$/.test(name));
  const deleted = rows(diff('--diff-filter=D', NAMES));
  const deletedTests = deleted.filter((name) => TEST_FILE.test(name));
  const loosened = added
    .filter((l) => !/\.(md|html)$/.test(l.file) && LOOSENED.test(l.text))
    .map((l) => `${l.file}:${String(l.line)}:${l.text}`.slice(0, 140));
  const configs = names.filter((name) => CHECK_CONFIG.test(name));
  const squash = rows(git('log', '--format=%h %s', commits)).filter((l) => SQUASH.test(l));
  const whitespace = rows(diff('--check')).filter((l) => /^[^+].*:\d+: (trailing|space before|new blank)/.test(l)).length;
  return [
    range,
    ...listed('must', 'conflict marker', markers),
    ...listed('must', 'agent instructions changed', instructions),
    ...secrets(cwd, commits),
    ...listed('look', 'deleted test file', deletedTests),
    ...fewerAssertions(changed, names, deleted),
    ...listed('look', 'skip or lint-off marker', loosened),
    ...listed('look', 'check config changed', configs),
    ...listed('look', 'commit to squash', squash),
    ...largeFiles(cwd, at, names),
    ...(whitespace > 0 ? [`look: whitespace: ${String(whitespace)} line(s), git diff --check ${base}...${at}`] : []),
    ...conflicts(cwd, branch, at),
  ];
}

/** The checkbox lines of the ticket the build was given. */
const criteria = (ticket: string | null) =>
  ticket && existsSync(ticket)
    ? rows(readFileSync(ticket, 'utf8')).flatMap((line) => {
        const text = /^\s*[-*] \[[ xX]\] (.*)$/.exec(line)?.[1];
        return text === undefined ? [] : [`criterion: ${text}`];
      })
    : [];

type Range = { workspace: string; dir: string; base: string; branch: string; at: string; ticket: string | null };

/** Checks base...at. One log per set of inputs: the Builder's run serves the Reviewer, another range leaves it alone. */
export function precheck({ workspace, dir, base, branch, at, ticket }: Range) {
  const from = commitOf(workspace, base);
  if (!from) {
    throw new Refusal(`precheck: base ${base} is not a commit in ${workspace}`);
  }
  const dirty = dirtyOf(workspace).join(',');
  const wanted = criteria(ticket);
  const key = String(crc32([from, commitOf(workspace, branch), dirty, ...wanted].join('\n')));
  const log = join(dir, 'logs', `precheck-${shortOf(workspace, at)}-${key}.log`);
  let text = existsSync(log) ? readFileSync(log, 'utf8') : '';
  // A run without its secret scan is no result to keep.
  if (!text || /^skip: |gitleaks could not run/m.test(text)) {
    const lines = [...(dirty ? [`look: uncommitted, not in this check: ${dirty}`] : []), ...inspect(workspace, base, branch, at), ...wanted];
    text = lines.join('\n') + '\n';
    mkdirSync(dirname(log), { recursive: true });
    const tmp = `${log}.${String(process.pid)}`;
    writeFileSync(tmp, text);
    renameSync(tmp, log);
  }
  const count = (kind: string) => rows(text).filter((line) => line.startsWith(`${kind}:`)).length;
  const must = count('must');
  return { log, must, text: `${text}precheck: ${String(must)} must, ${String(count('look'))} look, log ${log}` };
}
