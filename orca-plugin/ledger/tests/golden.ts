// Python's output for the existing fixtures, frozen as committed JSON in tests/golden/.
// Not Python parity any more: build-branch-switch.json and orca-runs-run-detail.json had their `features` fields and the
// "Feature Runs" Markdown section removed by hand when the Runs tab and Git defect backend were deleted (panel-only, 2026-12-01);
// every other file is still the frozen Python output. repo-defects.json went with the Git defect code. The Python
// dashboard produced these once, against the team fixture in tests/fixtures/team and reproducible git
// commits; its sources and the recorders are in git history (the commit that adds this directory, and its
// parent). Placeholders: $ROOT and $REALROOT stand for the scratch directory, $FIXTURES for tests/fixtures
// written the way the dashboard prints a path under the home directory (with a leading ~), $HOME_TO_ROOT for the
// way from the home directory up to `/` (how a project outside it is shown, e.g. ../../repo). They are
// substituted in the parsed values and keys, never in the serialized text, so a path containing quotes,
// backslashes or other JSON-significant characters cannot break the file.
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';

const fixtures = join(import.meta.dirname, 'fixtures');
const tilde = (path: string) => (path.startsWith(homedir() + '/') ? '~' + path.slice(homedir().length) : path);

// The caller names the shape it expects; the frozen JSON is trusted test data, so it is not validated.
export function golden<T = unknown>(label: string, root: string): T {
  const replacements: [string, string][] = [
    ['$FIXTURES', tilde(fixtures)],
    ['$HOME_TO_ROOT', relative(homedir(), '/')],
    ['$REALROOT', realpathSync(root)],
    ['$ROOT', root],
  ];
  const fill = (text: string) => replacements.reduce((out, [from, to]) => out.split(from).join(to), text);
  const walk = (value: unknown): unknown =>
    typeof value === 'string'
      ? fill(value)
      : Array.isArray(value)
        ? value.map(walk)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([key, item]) => [fill(key), walk(item)]))
          : value;
  return walk(JSON.parse(readFileSync(join(import.meta.dirname, 'golden', label + '.json'), 'utf8'))) as T;
}
