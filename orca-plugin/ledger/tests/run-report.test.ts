import './team-env.ts';
import { array, unknown, required } from '../json.ts';
import { env as processEnv } from '../config.ts';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { Store } from '../store.ts';
import { projections } from '../derived.ts';
import { golden } from './golden.ts';
import { calls, now } from './orca-run-calls.ts';

const script = join(import.meta.dirname, '../run-report.ts');
function ledger(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'run-report-'));
  const store = new Store(root);
  for (const [cmd, data] of Object.entries(calls)) {
    const args = archiveArgs(cmd);
    store.record(store.source('orca', JSON.stringify([cmd, ...args])), 1, 'result', Buffer.from(JSON.stringify(data)));
  }
  projections(store)();
  store.db.close();
  t.after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}
const run = (home: string, ...args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { env: { ...processEnv, AGENT_LEDGER_HOME: home }, encoding: 'utf8' });

void test('run-report prints the run-detail Markdown of the golden fixture and exits 0', (t) => {
  const home = ledger(t);
  const out = run(home, 'run_a', '--now', String(now));
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, required(array(unknown)(golden('orca-runs-run-detail', home)))[2]);
});

void test('an unknown or missing Run id, or a missing ledger, exits non-zero with one line on stderr', (t) => {
  const home = ledger(t);
  for (const [args, code, home_] of [
    [['nope', '--now', String(now)], 1, home],
    [['a\nb\rc', '--now', String(now)], 1, home],
    [[], 2, home],
    [['run_a', '--days', '0'], 2, home],
    [['run_a'], 3, join(home, 'missing')],
  ] as const) {
    const out = run(home_, ...args);
    assert.equal(out.status, code, args.join(' '));
    assert.equal(out.stdout, '');
    assert.match(out.stderr, /^[^\n\r]+\n$/, out.stderr);
  }
});

void test('it reads while another process holds the ingest lock', async (t) => {
  const home = ledger(t);
  const holder = spawn(process.execPath, [join(import.meta.dirname, 'lock-child.ts'), home], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => holder.kill());
  const [first]: unknown[] = await once(holder.stdout, 'data').then((args: unknown[]) => args);
  assert.match(String(first), /^held /);
  const out = run(home, 'run_a', '--now', String(now));
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, required(array(unknown)(golden('orca-runs-run-detail', home)))[2]);
});

function archiveArgs(cmd: string) {
  if (cmd === 'run-list') {
    return ['--page', '0'];
  }
  return cmd === 'worker-show' ? ['--dispatch', 'd'] : ['--run', 'run_a'];
}
