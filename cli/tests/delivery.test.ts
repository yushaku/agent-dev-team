// verify, accept, close and pr-preflight against a real git repo.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { lock } from '../state/lock.ts';
import { BUILD_ARGS, each, flow, team, test } from './fixture.ts';

type At = ReturnType<typeof flow>;
const CONFIG = '.team/config.yaml';
const VERIFY = 'verify';
const ACCEPT = 'accept';
const CLOSE = 'close';
const MERGE = '--merge';
const REMOVE = '--remove-worktree';
const UNREVIEWED = '--unreviewed';
const PASS = 'pass';
const STAGE = '- Stage: review.\n';
const MATERIAL = '--material';
const SELECTION = '--selection';
const RELEASE = 'release note only';
const DELETE_BRANCH = '--delete-branch';
const STOP = '--stop-workers';
const RUN_Y = '.team/y/run.json';

const read = (path: string) => readFileSync(path, 'utf8');
/** Replaces the commands section of the config, keeping the models. */
const commands = (at: At, verify: string[], more: string[] = []) => {
  const models = read(join(at.repo, CONFIG)).replace(/^commands:\n(?: {2}.*\n)+/, '');
  const list = verify.map((command) => `    - ${JSON.stringify(command)}`);
  writeFileSync(join(at.repo, CONFIG), ['commands:', ...more, '  verify:', ...list, ''].join('\n') + models);
};
/** `team verify`, with the log it names. */
const verifyLog = async (at: At) => {
  const r = await at.call([VERIFY]);
  return { ...r, log: /log ([^\s)]+)/.exec(r.stdout)?.[1] ?? '' };
};

test('verify runs the commands one at a time, logs each result and reuses a green log of the same list', async () => {
  const at = flow();
  commands(at, ['echo one', 'false']);
  const failed = await at.call([VERIFY]);
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /verify ok: echo one\nverify FAILED: false/);
  commands(at, ['echo one']);
  const { log } = await verifyLog(at);
  assert.match(read(log), /^\$ echo one\none\n# ok: echo one\n# commands: \d+\n# result: ok\n$/);
  assert.match(await at.ok([VERIFY, '--reuse']), /reused .*\nverify ok \(reused\): echo one/);
  commands(at, ['echo one', 'false']);
  assert.match((await at.call([VERIFY, '--reuse'])).stdout, /verify FAILED: false/);
  writeFileSync(join(at.repo, 'stray'), '');
  const dirty = await at.call([VERIFY]);
  assert.match(dirty.stderr, /does not count/);
  assert.match(dirty.stdout, /-dirty\.log/);
});

test('verify --reuse on a dirty tree reruns, even with a green log of that commit', async () => {
  // The unwritable npm cache makes verify print a notice between its log line and the results.
  await each([0o755, 0o555], async (mode) => {
    const at = flow();
    const home = join(dirname(at.repo), 'home');
    mkdirSync(join(home, '.npm'), { recursive: true });
    chmodSync(join(home, '.npm'), mode);
    const extra = { HOME: home, TMPDIR: dirname(at.repo), npm_config_cache: '' };
    const log = /log (\S+)/.exec((await at.call([VERIFY], extra)).stdout)?.[1] ?? '';
    const green = read(log);
    writeFileSync(join(at.repo, 'stray'), '');
    const dirty = await at.call([VERIFY, '--reuse'], extra);
    chmodSync(join(home, '.npm'), 0o755);
    assert.match(dirty.stderr, /does not count/);
    assert.match(dirty.stdout, /, log \S+-dirty\.log\n/);
    assert.match(dirty.stdout, /^verify ok: true$/m);
    assert.equal(dirty.stdout.includes('not writable'), mode === 0o555);
    assert.equal(read(log), green);
  });
});

test('parallel verify runs the commands at once, keeps each output whole and fails on one failure', async () => {
  const at = flow();
  const ran = join(dirname(at.repo), 'b.ran');
  // a passes only when b runs while it waits.
  const a = `echo a-start; i=0; while [ ! -f ${ran} ]; do i=$((i+1)); [ $i -lt 200 ] || exit 1; sleep 0.1; done; echo a-end`;
  const b = `echo b-start; : >${ran}; echo b-end`;
  commands(at, [a, b], ['  parallel: true']);
  const green = await verifyLog(at);
  assert.equal(green.status, 0, green.stdout);
  assert.match(read(green.log), /\na-start\na-end\n# ok: [\s\S]*\nb-start\nb-end\n# ok: /);
  commands(at, [b, 'false'], ['  parallel: true']);
  const failed = await verifyLog(at);
  assert.equal(failed.status, 1);
  assert.match(read(failed.log), /# FAILED: false\n# commands: \d+\n# result: failed\n$/);
});

test('serial verify waits for the verify that holds the lock', async () => {
  const at = flow();
  commands(at, ['true'], ['  serial: true']);
  const held = lock(join(at.repo, '.team/verify.lock.db'), 0);
  const child = spawn(team, [VERIFY], { cwd: at.repo, env: at.vars });
  const exit = once(child, 'exit');
  const [waiting] = (await once(child.stderr, 'data')) as [Buffer];
  assert.match(String(waiting), /waiting for another verify/);
  assert.equal(child.exitCode, null);
  held.close();
  assert.deepEqual(await exit, [0, null]);
});

test('verify gives npm a writable cache only when the default one is not writable', async () => {
  const at = flow();
  commands(at, ['echo cache=$npm_config_cache']);
  const home = join(dirname(at.repo), 'home');
  mkdirSync(join(home, '.npm'), { recursive: true });
  const cache = async (extra: Record<string, string>) => {
    const r = await at.call([VERIFY], { HOME: home, TMPDIR: dirname(at.repo), npm_config_cache: '', ...extra });
    return /^cache=(.*)$/m.exec(read(/log (\S+)/.exec(r.stdout)?.[1] ?? ''))?.[1];
  };
  assert.equal(await cache({}), '');
  assert.equal(await cache({ npm_config_cache: '/x/y' }), '/x/y');
  chmodSync(join(home, '.npm'), 0o555);
  assert.equal(await cache({}), join(dirname(at.repo), 'team-npm-cache'));
  writeFileSync(join(home, '.npmrc'), `cache=${join(home, 'configured')}\n`);
  assert.equal(await cache({}), '');
  chmodSync(join(home, '.npm'), 0o755);
});

test('accept opens Gate 2 only for a pass review of what is checked out, with a green verify', async () => {
  const at = flow();
  const handoff = join(at.feature, 'handoff.md');
  writeFileSync(handoff, STAGE);
  await at.built();
  await at.refused([ACCEPT], /no dispatched review Task/);
  const review = await at.reviewed('changes requested');
  await at.refused([ACCEPT], /not pass/);
  at.submitted(PASS, review);
  at.commit('late');
  await at.refused([ACCEPT], /changed since the reviewed \w+: late/);
  writeFileSync(join(at.repo, 'dirt'), '');
  await at.refused([ACCEPT, UNREVIEWED, 'x'], /uncommitted changes/);
  at.git('clean', '-qf');
  commands(at, ['false']);
  const red = await at.call([ACCEPT, UNREVIEWED, 'x']);
  assert.match(red.stderr, /verify failed/);
  commands(at, ['true']);
  await at.ok([VERIFY]);
  const down = await at.call([ACCEPT, UNREVIEWED, 'x'], { FAKE_FAIL: 'orchestration gate-create' });
  assert.equal(down.status, 1);
  assert.equal(at.state().gates, undefined);
  assert.equal(read(handoff), STAGE);
  const material = join(at.feature, 'reports/delivery.md');
  assert.match(await at.ok([ACCEPT, MATERIAL, material, UNREVIEWED, RELEASE]), /^verify ok \(reused\): true$/m);
  const [gate] = at.state().gates as [{ name: string; status: string; material: string }];
  assert.deepEqual([gate.name, gate.status, gate.material], ['gate2', 'open', material]);
  assert.match(at.tasks().find(([id]) => id === review)?.[1].processed?.next ?? '', /^Gate 2 \(PO\); unreviewed since \w+: release note only$/);
  assert.equal(read(handoff), STAGE);
  assert.match(read(at.vars.MARKER), /worktree set .*in-review/);
  await at.refused([ACCEPT, MATERIAL, 'other.md', UNREVIEWED, 'x'], /gate2 is open with material/);
  await at.refused(['gate', 'open', 'gate2', MATERIAL, 'm'], /already open/);
  await at.ok(['gate', 'resolve', 'gate2', '--answer', 'yes, ship']);
  assert.match(read(at.vars.MARKER), /gate-resolve --id gate_2 --resolution yes, ship/);
});

test('accept refuses a review with no target unless told why', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(PASS);
  const state = at.state() as { tasks: Record<string, object> };
  state.tasks[review] = { ...state.tasks[review], target: null };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
  await at.refused([ACCEPT], /cannot tell which commit/);
  assert.match(await at.ok([ACCEPT, UNREVIEWED, 'read by hand']), /gate gate2 opened/);
});

test('accept refuses what verify itself changed: an untracked file or a new commit', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(PASS);
  const stopped = async (command: string, message: RegExp) => {
    commands(at, [command]);
    const r = await at.call([ACCEPT]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, message);
    assert.equal(at.state().gates, undefined);
    assert.equal(at.tasks().find(([id]) => id === review)?.[1].processed, undefined);
    assert.doesNotMatch(read(at.vars.MARKER), /in-review/);
  };
  await stopped('touch from-verifier', /uncommitted changes in .*from-verifier/);
  at.git('clean', '-qf');
  await stopped('git commit -q --allow-empty -m during', /HEAD moved from \w+ to \w+ during verify/);
});

/** Waits until `path` exists, and holds `text` when given; fails after 20s. */
async function appears(path: string, text?: RegExp) {
  const deadline = Date.now() + 20_000;
  const poll = async (): Promise<void> => {
    if (existsSync(path) && (!text || text.test(read(path)))) {
      return;
    }
    assert.ok(Date.now() < deadline, `no ${path}`);
    await delay(20);
    await poll();
  };
  await poll();
}

/** Feature `y` in a worktree of its own, with one commit. */
async function worktree(at: ReturnType<typeof flow>, file: string) {
  writeFileSync(join(at.repo, '.git/info/exclude'), '.team\nclaude\n');
  await at.ok(['init', 'y', '--objective', 'o']);
  // `close --merge` asks for every other Run of the repo to be closed.
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...at.state(), closed: { at: 'then' } }));
  const path = join(at.vars.FAKE_WT, 'y');
  const git = (...args: string[]) => at.gitAt(at.repo, ...args);
  mkdirSync(dirname(join(path, file)), { recursive: true });
  writeFileSync(join(path, file), 'feature\n');
  at.gitAt(path, 'add', '.');
  at.gitAt(path, 'commit', '-qm', `add ${file}`);
  const closed = () => (JSON.parse(read(join(at.repo, RUN_Y))) as { closed?: { merged: boolean; worktreeRemoved: boolean } }).closed;
  return { path, git, closed };
}

test('close --merge makes a merge commit, verifies on base, releases and removes the worktree', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  commands(at, ['test -f a.txt']);
  await at.ok(['start', 'y', 'builder', '--catalog', 'w', '--goal', 'g', '--scope', 's', SELECTION, 'x']);
  writeFileSync(join(y.path, 'dirty'), '');
  const dirty = await at.call([CLOSE, 'y', REMOVE]);
  assert.match(dirty.stderr, /uncommitted changes/);
  assert.doesNotMatch(read(at.vars.MARKER), /worker-release/);
  at.gitAt(y.path, 'clean', '-qf');
  assert.match((await at.call([CLOSE, 'y', REMOVE], {}, y.path)).stderr, /run from outside/);
  assert.match((await at.call([CLOSE, 'y', DELETE_BRANCH])).stderr, /--delete-branch needs --remove-worktree/);
  const out = await at.ok([CLOSE, 'y', MERGE, REMOVE, DELETE_BRANCH]);
  assert.match(out, /verify ok: test -f a\.txt[\s\S]*release ctx_\d+[\s\S]*board: completed/);
  assert.equal(y.git('log', '-1', '--format=%P').split(' ').length, 2);
  assert.match(read(at.vars.MARKER), /worktree rm --worktree path:\S+\/wt\/y --delete-branch/);
  assert.deepEqual([y.closed()?.merged, y.closed()?.worktreeRemoved], [true, true]);
});

test('close --merge closes nothing on a conflict or a failed verify', async () => {
  await each(['conflict', VERIFY], async (failure) => {
    const at = flow();
    at.git('switch', '-q', 'main');
    const y = await worktree(at, 'a.txt');
    if (failure === 'conflict') {
      writeFileSync(join(at.repo, 'a.txt'), 'main\n');
      y.git('add', 'a.txt');
      y.git('commit', '-qm', 'main a');
    } else {
      commands(at, ['false']);
    }
    const before = y.git('rev-parse', 'HEAD');
    const r = await at.call([CLOSE, 'y', MERGE]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, failure === 'conflict' ? /conflict merging .*merge aborted/ : /ORIG_HEAD/);
    assert.equal(y.git('rev-parse', 'HEAD') === before, failure === 'conflict');
    assert.equal(y.git('status', '--porcelain', '--untracked-files=no'), '');
    assert.equal(y.closed(), undefined);
    assert.ok(existsSync(y.path));
  });
});

test('close --merge refuses while another Run is not closed, naming it', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  const { closed: _closed, ...open } = at.state();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(open));
  const before = y.git('rev-parse', 'HEAD');
  const r = await at.call([CLOSE, 'y', MERGE]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /close --merge: Run not closed: x;/);
  assert.equal(y.git('rev-parse', 'HEAD'), before);
  assert.equal(y.closed(), undefined);
  await at.ok([CLOSE, 'y']);
});

test('a final QC verdict closes a solo Run, so close --merge of another is refused only while its QC Task is open', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  const solo = ['solo', 'qc-main', '--role', 'qc', '--goal', 'smoke'];
  const run = () => JSON.parse(read(join(at.repo, '.team/qc-main/run.json'))) as { closed?: { merged: boolean; worktreeRemoved: boolean } };
  const made = await at.call(solo);
  assert.equal(made.status, 0, made.stderr);
  const { report } = JSON.parse(made.stdout) as { report: string };
  const refusal = /close --merge: Run not closed: qc-main;/;
  assert.match((await at.call([CLOSE, 'y', MERGE])).stderr, refusal); // running
  writeFileSync(report, read(report).replaceAll(/^FILL:.*$/gm, 'checked'));
  await at.ok(['submit', report, '--verdict', 'blocked']);
  assert.equal(run().closed, undefined);
  assert.match((await at.call([CLOSE, 'y', MERGE])).stderr, refusal);
  await at.ok(['submit', report, '--verdict', 'needs human']);
  assert.deepEqual([run().closed?.merged, run().closed?.worktreeRemoved], [false, false]);
  assert.match(await at.ok(['status', 'qc-main']), /^stage: closed$/m);
  assert.match(read(at.vars.MARKER), /worktree set --worktree path:\S+\/repo --workspace-status completed/);
  const closing = read(report);
  const late = await at.call(['submit', report, '--verdict', 'blocked']);
  assert.match(late.stderr, /blocked after the Task was completed/);
  assert.equal(read(report), closing);
  assert.notEqual(run().closed, undefined);
  // A new QC Task opens the Run again, on the board too.
  const from = read(at.vars.MARKER).length;
  assert.equal((await at.call(solo)).status, 0);
  assert.equal(run().closed, undefined);
  assert.match(read(at.vars.MARKER).slice(from), /--workspace-status in-progress/);
  const again = JSON.parse(await at.ok(solo)) as { report: string };
  writeFileSync(again.report, read(again.report).replaceAll(/^FILL:.*$/gm, 'checked'));
  await at.ok(['submit', again.report, '--verdict', 'fix first']);
  await at.ok([CLOSE, 'y', MERGE]);
});

test('a final QC verdict leaves a Run that solo did not create open', async () => {
  const at = flow();
  const { closed: _closed, ...open } = at.state();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(open));
  writeFileSync(join(at.repo, '.git/info/exclude'), '.team\nclaude\n');
  const { report } = JSON.parse(await at.ok(['solo', 'x', '--role', 'qc', '--goal', 'smoke'])) as { report: string };
  writeFileSync(report, read(report).replaceAll(/^FILL:.*$/gm, 'checked'));
  await at.ok(['submit', report, '--verdict', 'ship']);
  assert.equal(at.state().closed, undefined);
});

test('close --merge refuses for an open Run with a nested feature name, naming it in full', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  await at.ok(['init', 'group/z', '--here', '--objective', 'o']);
  const r = await at.call([CLOSE, 'y', MERGE]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /close --merge: Run not closed: group\/z;/);
  assert.equal(y.closed(), undefined);
});

test('close --merge takes a run.json that is not a Run record for an input file', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  await worktree(at, 'a.txt');
  for (const dir of ['.team/y/inputs', '.team/notes']) {
    mkdirSync(join(at.repo, dir), { recursive: true });
    writeFileSync(join(at.repo, dir, 'run.json'), '{"example":true}');
  }
  await at.ok([CLOSE, 'y', MERGE]);
});

/** A team repo, as far as `close --merge` looks: bin/team and a bin/setup that says it ran. */
function teamRepo(at: ReturnType<typeof flow>, setup: string) {
  at.git('switch', '-q', 'main');
  mkdirSync(join(at.repo, 'bin'));
  writeFileSync(join(at.repo, 'bin/team'), '');
  writeFileSync(join(at.repo, 'bin/setup'), `#!/bin/sh\n${setup}\n`, { mode: 0o755 });
  at.git('add', 'bin');
  at.git('commit', '-qm', 'team repo');
}

test('close --merge runs bin/setup only when the merge touched cli/, bin/ or skills/', async () => {
  await each(['cli/a.ts', 'skills/a.md', 'bin/a', 'docs/a.md'], async (file) => {
    const at = flow();
    teamRepo(at, 'echo linked; echo "setup: ok"');
    const y = await worktree(at, 'a.txt');
    mkdirSync(join(y.path, dirname(file)), { recursive: true });
    writeFileSync(join(y.path, file), 'x');
    at.gitAt(y.path, 'add', '.');
    at.gitAt(y.path, 'commit', '-qm', file);
    const out = await at.ok([CLOSE, 'y', MERGE]);
    assert.equal(out.includes('linked\nsetup: ok'), file !== 'docs/a.md', file);
  });
});

test('a bin/setup that fails after the merge fails the close with its output, also on the rerun', async () => {
  const at = flow();
  teamRepo(at, 'echo "missing: thing"; echo broke >&2; exit 1');
  const y = await worktree(at, 'bin/a');
  await each([1, 2], async () => {
    const r = await at.call([CLOSE, 'y', MERGE]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /missing: thing\nbroke\nteam: close --merge: bin\/setup failed/);
    assert.equal(y.closed(), undefined);
    assert.doesNotMatch(read(at.vars.MARKER), /worker-release/);
  });
});

test('close --merge runs bin/setup before the verify that needs what it installs', async () => {
  const at = flow();
  teamRepo(at, 'touch installed');
  await worktree(at, 'cli/a.ts');
  commands(at, ['test -f installed']);
  await at.ok([CLOSE, 'y', MERGE]);
});

test('close --merge fails and leaves the Run open when the merge removed bin/setup from a team repo', async () => {
  const at = flow();
  teamRepo(at, 'exit 0');
  const y = await worktree(at, 'a.txt');
  at.gitAt(y.path, 'rm', '-q', 'bin/setup');
  at.gitAt(y.path, 'commit', '-qm', 'drop setup');
  const r = await at.call([CLOSE, 'y', MERGE]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /the merge removed bin\/setup/);
  assert.equal(y.closed(), undefined);
});

test('close releases every Dispatch of every Task, also a replaced one', async () => {
  const at = flow();
  const first = await at.built();
  await at.ok(['dispatch', 'x', first]);
  await at.ok(BUILD_ARGS);
  await at.ok([CLOSE, 'x']);
  const released = [...read(at.vars.MARKER).matchAll(/worker-release --dispatch (\S+)/g)].map(([, id]) => id);
  const { tasks } = at.state() as { tasks: Record<string, { dispatches: { id: string }[] }> };
  assert.equal(released.length, 3);
  assert.deepEqual(
    released,
    Object.values(tasks).flatMap((task) => task.dispatches.map((d) => d.id)),
  );
});

test('pr-preflight asks about another author and measures live wip lines, until the commit is pushed', async () => {
  const at = flow();
  const origin = join(dirname(at.repo), 'origin.git');
  at.git('init', '-q', '--bare', origin);
  at.git('remote', 'add', 'origin', origin);
  at.git('push', '-q', 'origin', 'main');
  writeFileSync(join(at.repo, 'w.txt'), 'x\n');
  at.git('add', 'w.txt');
  at.git('-c', 'user.email=other@x', '-c', 'user.name=Other', 'commit', '-qm', 'WIP: try');
  writeFileSync(join(at.repo, 'd.txt'), 'y\n');
  at.git('add', 'd.txt');
  at.git('commit', '-qm', 'wip: dead');
  at.git('rm', '-q', 'd.txt');
  at.git('commit', '-qm', 'drop d');
  const out = await at.ok(['pr-preflight', 'main']);
  assert.match(out, /^ask PO: \w+ by other@x \(WIP: try\)/m);
  assert.match(out, /\(WIP: try\): 1 live line\(s\); squash/);
  assert.match(out, /\(wip: dead\): no live lines; safe to drop/);
  assert.match(out, /^preflight: 2 item\(s\) for the PO$/m);
  at.git('push', '-q', 'origin', 'HEAD:refs/heads/feat/x');
  assert.doesNotMatch(await at.ok(['pr-preflight', 'main']), /^ask PO/m);
});

test('close refuses while gate2 is open, whatever the flags, and changes nothing', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  const file = join(at.repo, RUN_Y);
  const gate = { name: 'gate2', id: 'gate_9', task: 't', material: 'm', status: 'open' };
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(read(file)) as object), gates: [gate] }));
  const head = y.git('rev-parse', 'HEAD');
  const calls = read(at.vars.MARKER);
  await each([[], [MERGE], [REMOVE], [DELETE_BRANCH], [MERGE, REMOVE, DELETE_BRANCH]], async (flags) => {
    const r = await at.call([CLOSE, 'y', ...flags]);
    assert.equal(r.status, 1, flags.join(' '));
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /gate2 is open \(gate_9\).*team gate resolve gate2/);
  });
  assert.equal(read(at.vars.MARKER), calls);
  assert.equal(y.git('rev-parse', 'HEAD'), head);
  assert.equal(y.closed(), undefined);
  assert.ok(existsSync(y.path));
});

test('close --delete-branch says whether the branch is gone', async () => {
  await each([false, true], async (deleted) => {
    const at = flow();
    at.git('switch', '-q', 'main');
    await worktree(at, 'a.txt');
    const r = await at.call([CLOSE, 'y', REMOVE, DELETE_BRANCH], deleted ? { FAKE_DELETE_BRANCH: 'feat/y' } : {});
    assert.equal(r.status, 0, r.stderr);
    if (deleted) {
      assert.match(r.stdout, /removed \S+ and its branch/);
    } else {
      assert.match(r.stdout, /branch feat\/y was kept \(Orca: preserved; not merged into main\)/);
      assert.doesNotMatch(r.stdout, /and its branch/);
    }
  });
});

test('close --delete-branch claims nothing when git cannot look for the branch', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  await worktree(at, 'a.txt');
  const file = join(at.repo, RUN_Y);
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(read(file)) as object), main: dirname(at.repo) }));
  const r = await at.call([CLOSE, 'y', REMOVE, DELETE_BRANCH]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /unknown whether branch feat\/y was deleted \(Orca: preserved\): git failed/);
  assert.doesNotMatch(r.stdout, /and its branch|was kept|not merged/);
});

test('a gate2 opened while close runs waits for it, and close waits for one being opened', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  const open = ['gate', 'y', 'open', 'gate2', MATERIAL, 'm'];
  const started = join(at.repo, '.git', 'verifying');
  commands(at, [`touch ${started} && sleep 2`]);
  const closing = at.call([CLOSE, 'y', MERGE]);
  await appears(started);
  const late = await at.call(open);
  assert.equal((await closing).status, 0);
  assert.equal(late.status, 1);
  assert.match(late.stderr, /the Run is closed/);

  const file = join(at.repo, RUN_Y);
  const { closed: _closed, ...state } = JSON.parse(read(file)) as Record<string, unknown>;
  writeFileSync(file, JSON.stringify(state));
  const opening = at.call(open, { FAKE_SLEEP: '2' });
  await appears(at.vars.MARKER, /gate-create/);
  const close = await at.call([CLOSE, 'y']);
  assert.equal((await opening).status, 0);
  assert.equal(close.status, 1);
  assert.match(close.stderr, /gate2 is open/);
  assert.equal(y.closed(), undefined);
});

test('close --delete-branch does not call a branch it cannot read deleted', async () => {
  const at = flow();
  at.git('switch', '-q', 'main');
  await worktree(at, 'a.txt');
  const ref = join(at.repo, '.git/refs/heads/feat/y');
  // Unreadable only once the worktree is gone: close itself reads HEAD before that.
  const r = await at.call([CLOSE, 'y', REMOVE, DELETE_BRANCH], { FAKE_LOCK_REF: ref });
  chmodSync(ref, 0o644);
  assert.match(r.stdout, /unknown whether branch feat\/y was deleted/);
  assert.doesNotMatch(r.stdout, /and its branch|was kept/);
});

/** Feature `y` with a Builder and a Reviewer at work and one finished Builder, as Orca lists them. */
async function inFlight(at: ReturnType<typeof flow>) {
  at.git('switch', '-q', 'main');
  const y = await worktree(at, 'a.txt');
  const file = join(at.repo, RUN_Y);
  const tasks = Object.fromEntries(
    ['builder', 'reviewer', 'builder'].map((role, i) => [
      `task_${String(i + 1)}`,
      { spec: 's', role, dispatches: [{ id: `ctx_old${String(i + 1)}` }, { id: `ctx_${String(i + 1)}` }] },
    ]),
  );
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(read(file)) as object), tasks }));
  const statuses = ['dispatched', 'dispatched', 'completed'].map((status, i) => ({ id: `task_${String(i + 1)}`, status, dispatchId: `ctx_${String(i + 1)}` }));
  return { ...y, env: { FAKE_TASKS: JSON.stringify(statuses) } };
}

const CHANGES = /worker-stop|worker-release|worktree (rm|set)|task-update/;

test('close refuses while a worker Task is running, naming each, whatever the flags', async () => {
  const at = flow();
  const y = await inFlight(at);
  const head = y.git('rev-parse', 'HEAD');
  const setup = read(at.vars.MARKER).length;
  await each([[], [MERGE], [REMOVE], [MERGE, REMOVE, DELETE_BRANCH]], async (flags) => {
    const r = await at.call([CLOSE, 'y', ...flags], y.env);
    assert.equal(r.status, 1, flags.join(' '));
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /still running: task_1 \(builder\), task_2 \(reviewer\);.*--stop-workers/);
  });
  assert.doesNotMatch(read(at.vars.MARKER).slice(setup), CHANGES);
  assert.equal(y.git('rev-parse', 'HEAD'), head);
  assert.equal(y.closed(), undefined);
  assert.ok(existsSync(y.path));
});

test('close --stop-workers stops each running Dispatch, lists it, then closes', async () => {
  const at = flow();
  const y = await inFlight(at);
  const r = await at.call([CLOSE, 'y', STOP], y.env);
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout;
  assert.match(out, /^stopped ctx_1 \(task_1 builder\): stopped\nstopped ctx_2 \(task_2 reviewer\): stopped\nrelease /);
  const called = read(at.vars.MARKER);
  assert.deepEqual(
    [...called.matchAll(/worker-stop --dispatch (\S+)/g)].map(([, id]) => id),
    ['ctx_1', 'ctx_2'],
  );
  assert.match(called, /task-update --id task_1 --status failed --result cancelled[\s\S]*worker-release/);
  assert.ok(y.closed());
  const state = JSON.parse(read(join(at.repo, RUN_Y))) as { tasks: { [id: string]: { cancelled?: string } } };
  assert.deepEqual(
    Object.values(state.tasks).map((task) => task.cancelled),
    ['ctx_1', 'ctx_2', undefined],
  );
});

test('close --stop-workers stops nothing when close is refused, and closes nothing when a stop fails', async () => {
  const at = flow();
  const y = await inFlight(at);
  writeFileSync(join(y.path, 'dirty'), '');
  const setup = read(at.vars.MARKER).length;
  const dirty = await at.call([CLOSE, 'y', STOP, REMOVE], y.env);
  assert.match(dirty.stderr, /uncommitted changes/);
  assert.doesNotMatch(read(at.vars.MARKER).slice(setup), CHANGES);
  const head = y.git('rev-parse', 'HEAD');
  const failed = await at.call([CLOSE, 'y', STOP, MERGE], { ...y.env, FAKE_FAIL: 'orchestration worker-stop' });
  assert.equal(failed.status, 1, failed.stdout);
  assert.match(failed.stderr, /orca orchestration worker-stop failed/);
  assert.doesNotMatch(read(at.vars.MARKER), /worker-release/);
  assert.equal(y.git('rev-parse', 'HEAD'), head);
  assert.equal(y.closed(), undefined);
});

test('close --stop-workers stops and releases the Dispatch Orca lists, also one run.json never recorded', async () => {
  await each([[], [{ id: 'ctx_previous' }]], async (dispatches) => {
    const at = flow();
    const y = await inFlight(at);
    const file = join(at.repo, RUN_Y);
    writeFileSync(file, JSON.stringify({ ...(JSON.parse(read(file)) as object), tasks: { task_1: { spec: 's', role: 'builder', dispatches } } }));
    const env = { FAKE_TASKS: JSON.stringify([{ id: 'task_1', status: 'dispatched', dispatchId: 'ctx_live' }]) };
    const r = await at.call([CLOSE, 'y', STOP], env);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^stopped ctx_live \(task_1 builder\)/);
    const called = read(at.vars.MARKER);
    assert.doesNotMatch(called, /worker-stop --dispatch ctx_previous/);
    assert.match(called, /worker-release --dispatch ctx_live/);
    assert.ok(y.closed());
  });
});

test('close changes nothing when Orca does not say which Tasks or Dispatch are running', async () => {
  const at = flow();
  const y = await inFlight(at);
  const setup = read(at.vars.MARKER).length;
  const unnamed = JSON.stringify([
    { id: 'task_1', status: 'dispatched', dispatchId: 'ctx_1' },
    { id: 'task_2', status: 'dispatched' },
  ]);
  const cases: [string[], Record<string, string>, RegExp][] = [
    [[], { FAKE_EMPTY: 'orchestration task-list' }, /task-list returned no tasks/],
    [[STOP, MERGE], { FAKE_EMPTY: 'orchestration task-list' }, /task-list returned no tasks/],
    [[STOP, MERGE], { FAKE_TASKS: unnamed }, /no dispatchId for task_2 \(reviewer\)/],
  ];
  await each(cases, async ([flags, env, message]) => {
    const r = await at.call([CLOSE, 'y', ...flags], env);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, message);
  });
  assert.doesNotMatch(read(at.vars.MARKER).slice(setup), CHANGES);
  assert.equal(y.closed(), undefined);
});

test('a close that fails after --stop-workers releases the stopped Dispatch on the next close', async () => {
  await each(['verify', 'release'], async (failure) => {
    const at = flow();
    at.git('switch', '-q', 'main');
    const y = await worktree(at, 'a.txt');
    const file = join(at.repo, RUN_Y);
    writeFileSync(file, JSON.stringify({ ...(JSON.parse(read(file)) as object), tasks: { task_1: { spec: 's', role: 'builder', dispatches: [] } } }));
    commands(at, [failure === 'verify' ? 'false' : 'true']);
    const listed = (status: string) => ({ FAKE_TASKS: JSON.stringify([{ id: 'task_1', status, dispatchId: 'ctx_live' }]) });
    const first = await at.call([CLOSE, 'y', STOP, MERGE], {
      ...listed('dispatched'),
      ...(failure === 'release' ? { FAKE_FAIL: 'orchestration worker-release' } : {}),
    });
    assert.equal(first.status, 1, first.stdout);
    assert.equal(y.closed(), undefined);
    commands(at, ['true']);
    const before = read(at.vars.MARKER).length;
    const second = await at.call([CLOSE, 'y', MERGE], listed('failed'));
    assert.equal(second.status, 0, second.stderr);
    assert.match(read(at.vars.MARKER).slice(before), /worker-release --dispatch ctx_live/);
    assert.ok(y.closed());
  });
});
