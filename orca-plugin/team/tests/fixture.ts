// A scratch repo with one feature and a fake orca, for running the real `bin/team`.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from '../config/env.ts';

export const team = join(import.meta.dirname, '../../../bin/team');

export function scratch() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'team-ts-')));
  const repo = join(root, 'repo');
  const feature = join(repo, '.team/x');
  const orca = join(root, 'orca');
  mkdirSync(feature, { recursive: true });
  const vars = {
    ...env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    TEAM_ORCA_BIN: orca,
    TEAM_FEATURE: '',
    MARKER: join(root, 'called'),
  };
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { env: vars });
  writeFileSync(
    orca,
    [
      '#!/bin/sh',
      'echo "$*" >>"$MARKER"',
      'sleep "${FAKE_SLEEP:-0}"',
      'n=$(grep -c . "$MARKER")',
      String.raw`printf '{"ok":true,"result":{"gate":{"id":"gate_%s"}}}' "$n"`,
    ].join('\n'),
  );
  chmodSync(orca, 0o755);
  writeFileSync(join(feature, 'run.json'), JSON.stringify({ workspace: { path: repo }, tasks: { task_1: {} } }));
  return { repo, feature, vars, state: () => JSON.parse(readFileSync(join(feature, 'run.json'), 'utf8')) as Record<string, unknown> };
}
