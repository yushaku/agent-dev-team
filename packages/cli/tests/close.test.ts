// `team close` from argv: on a fake Git for the decision, and on a real repository with ticket worktrees.
import assert from 'node:assert/strict';
import { access, chmod, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { orcaCli } from '../adapters/orca-cli.ts';
import type { ProjectConfig } from '../domain/config.ts';
import type { OrcaTask } from '../domain/snapshot.ts';
import { onFeature, type Team } from './on-feature.ts';
import { branch, commit, git, onRepo, type Repo } from './on-repo.ts';

const removeFlag = '--remove-worktree';
const gate = 'gate';
const gate2 = 'gate2';
const material = ['--material', 'm.md'] as const;
const approved = ['--approve', '--answer', 'ok'] as const;

const approveGate2 = async ({ team }: Team): Promise<void> => {
  await team(gate, 'open', gate2, ...material);
  await team(gate, 'resolve', gate2, ...approved);
};
const closedType = 'run.closed';
const reported = 'report.submitted';
const overrideFlag = '--override';
const closedEvents = async ({ record }: Team) => (await record()).filter(({ type }) => type === closedType);
const overridden = [overrideFlag, 'ticket-not-integrated', '--because', 'checked by hand'] as const;

void test('nothing dispatched: the branch stays, the Run closes once', () =>
  onFeature(async (run) => {
    await approveGate2(run);
    assert.deepEqual(await run.team('close', removeFlag), {
      code: 0,
      out: `recorded run.closed #4\n${branch} is at full-feature\nno ticket worktree to remove\nnothing to do; end the turn\n`,
      err: '',
    });
    const [event] = await closedEvents(run);
    assert.deepEqual([event.actor, event.idemKey, event.runId], ['orchestrator', 'close:f', 'run_1']);
    assert.deepEqual(event.data, { merged: false, branch, commit: 'full-feature', worktree_removed: false });
  }));

const closedRefusal = 'team: feature "f" is closed: its Run takes no more writes\n  fix: team init <new-feature> --objective "<text>"\n';

void test('a closed Run refuses every write and records nothing', () =>
  onFeature(async (run) => {
    await approveGate2(run);
    assert.equal((await run.team('close')).code, 0);
    const before = await run.record();
    const writes = [
      [gate, 'open', 'gate1', ...material],
      [gate, 'resolve', gate2, ...approved],
      ['dispatch', 'builder', '--ticket', '01'],
      ['integrate', '--ticket', '01'],
      ['close'],
      ['close', ...overridden],
      ['init', 'f', '--objective', 'o'],
    ];
    // One at a time: the commands share `process.exitCode`.
    await writes.reduce(async (done, argv) => {
      await done;
      assert.deepEqual(await run.team(...argv), { code: 1, out: '', err: closedRefusal }, argv.join(' '));
    }, Promise.resolve());
    assert.deepEqual(await run.record(), before);
  }));

void test('denied before gate2 is approved; an abandoned Run closes with a reason', () =>
  onFeature(async (run) => {
    const denied = await run.team('close');
    assert.equal(denied.code, 1);
    assert.match(denied.err, /has not approved gate2 \(it is not opened\)\n {2}fix: .*--override close-before-gate2 --because/);
    await run.team(gate, 'open', gate2, ...material);
    assert.match((await run.team('close')).err, /it is open/);
    assert.deepEqual(await closedEvents(run), []);
    assert.equal((await run.team('close', overrideFlag, 'close-before-gate2', '--because', 'abandoned')).code, 0);
    assert.deepEqual((await run.record()).at(-1)?.data, { policy: 'close-before-gate2', because: 'abandoned', command: 'close' });
  }));

void test('denied while a Task of the Run is dispatched, naming it', () => {
  const tasks: OrcaTask[] = [
    { id: 'task_1', status: 'completed', title: '01 builder' },
    { id: 'task_2', status: 'dispatched', title: '01 reviewer' },
  ];
  return onFeature(
    async (run) => {
      await approveGate2(run);
      const { code, err } = await run.team('close');
      assert.equal(code, 1);
      assert.match(err, /a worker still has task_2 \(01 reviewer\)\n {2}fix: .*--override worker-running/);
      assert.deepEqual(await closedEvents(run), []);
    },
    { orca: { tasks: () => Promise.resolve(tasks) } },
  );
});

void test('refused without a Run or without the feature branch', () =>
  onFeature(
    async (run) => {
      assert.match((await run.team('close', '--feature', 'other')).err, /feature "other" has no Run/);
      await approveGate2(run);
      assert.match((await run.team('close')).err, /feat\/f does not exist\n {2}fix: git branch feat\/f main,/);
    },
    { git: { findBranch: () => Promise.resolve(undefined) } },
  ));

void test('a pass that named no commit cannot be verified: refused unless overridden', () =>
  onFeature(async (run) => {
    await run.team(gate, 'open', 'gate1', ...material);
    await run.team(gate, 'resolve', 'gate1', ...approved, '--ticket', 't/01-x.md');
    // As an older CLI recorded it: no report has a commit.
    const task = (role: string) => ({ ticket: '01', role, round: 1, attempt: 1, orca_task_id: role, dispatch_id: role, catalog: 'c', workspace: '/w' });
    const report = (role: string, verdict: string) => ({ ticket: '01', role, round: 1, orca_task_id: role, verdict, report_path: '/r.md' });
    await run.record(
      { type: 'task.dispatched', data: task('builder') },
      { type: reported, data: report('builder', 'implemented') },
      { type: 'task.dispatched', data: task('reviewer') },
      { type: reported, data: report('reviewer', 'pass') },
      { type: 'ticket.integrated', data: { ticket: '01', commit: 'm', head: 'h' } },
    );
    await approveGate2(run);
    const denied = await run.team('close');
    assert.equal(denied.code, 1);
    assert.match(denied.err, /cannot verify that ticket 01 is in feat\/f: no report names the commit that passed\n {2}fix: .*--override ticket-not-integrated/);
    assert.deepEqual(await closedEvents(run), []);
    const done = await run.team('close', ...overridden);
    assert.equal(done.code, 0, done.err);
    assert.equal((await closedEvents(run)).length, 1);
  }));

void test('a passed ticket whose worktree Git cannot read holds close, and is kept when overridden', () =>
  onRepo(['01'], async (repo) => {
    const { dir, pass, approveGate2, team, worktree, removed } = repo;
    await pass('01', 'one.txt');
    await approveGate2();
    const path = worktree('01');
    await rm(path, { recursive: true });
    await git(dir, 'init', '-q', path);
    await git(path, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'alien');
    const denied = await team('close', removeFlag);
    assert.match(denied.err, /cannot verify that ticket 01 is in feat\/f: /);
    const done = await team('close', removeFlag, ...overridden);
    assert.equal(done.code, 0, done.err);
    assert.ok(done.out.includes(`kept ${path}: Git cannot read it`), done.out);
    assert.deepEqual(removed, []);
  }));

void test('a worktree whose HEAD cannot be read holds close; overridden, it is kept and named', () =>
  onRepo(['01'], async (repo) => {
    const { pass, approveGate2, team, worktree, removed } = repo;
    await pass('01', 'one.txt');
    await approveGate2();
    const path = worktree('01');
    // Later work that no check saw, then a pointer Git cannot follow.
    await commit(path, 'late.txt');
    await writeFile(join(path, '.git'), 'gitdir: /nonexistent\n');
    const denied = await team('close', removeFlag);
    assert.equal(denied.code, 1);
    assert.match(denied.err, /cannot verify that ticket 01 is in feat\/f: HEAD cannot be read\n/);
    assert.deepEqual(await closed(repo), []);
    const done = await team('close', removeFlag, ...overridden);
    assert.equal(done.code, 0, done.err);
    assert.ok(done.out.includes(`kept ${path}: Git cannot read it`), done.out);
    assert.deepEqual(removed, []);
  }));

const closed = async ({ events }: Repo) => events(closedType);
/** Built side by side, so each has its own worktree. */
const both = async ({ send, submit, worktree, approveGate2 }: Repo): Promise<void> => {
  await send('builder', '01');
  await send('builder', '02');
  const finish = async (ticket: string, file: string): Promise<void> => {
    await commit(worktree(ticket), file);
    await submit('builder', ticket, 'implemented');
    await send('reviewer', ticket);
    await submit('reviewer', ticket, 'pass');
  };
  await finish('01', 'one.txt');
  await finish('02', 'two.txt');
  await approveGate2();
};

void test('every ticket merged: the Run closes, and --remove-worktree removes each ticket worktree', () =>
  onRepo(['01', '02'], async (repo) => {
    const { dir, team, worktree, removed } = repo;
    await both(repo);
    const tip = await git(dir, 'rev-parse', branch);
    const done = await team('close', removeFlag);
    assert.deepEqual({ code: done.code, err: done.err }, { code: 0, err: '' });
    assert.ok(done.out.includes(`${branch} is at ${tip}\nremoved ${worktree('01')}\nremoved ${worktree('02')}\n`), done.out);
    // Their untracked .team/ reports go with them.
    assert.deepEqual(removed, [
      { path: worktree('01'), force: true },
      { path: worktree('02'), force: true },
    ]);
    assert.deepEqual((await closed(repo))[0].data, { merged: false, branch, commit: tip, worktree_removed: true });
    assert.equal(await git(dir, 'rev-parse', branch), tip);
  }));

void test('denied while a passed ticket is not in the feature branch', () =>
  onRepo(['01'], async (repo) => {
    const { dir, pass, approveGate2, team } = repo;
    await git(dir, 'switch', '-q', branch);
    await pass('01', 'one.txt');
    await approveGate2();
    const denied = await team('close');
    assert.equal(denied.code, 1);
    assert.match(denied.err, /ticket 01 passed but is not in feat\/f\n {2}fix: team integrate --ticket 01 --feature f, or --override ticket-not-integrated/);
    await git(dir, 'switch', '-q', 'main');
    assert.equal((await team('integrate', '--ticket', '01')).code, 0);
    assert.equal((await team('close')).code, 0);
  }));

void test('denied for commits a ticket worktree got after its merge', () =>
  onRepo(['01', '02'], async (repo) => {
    const { team, worktree } = repo;
    await both(repo);
    await commit(worktree('01'), 'late.txt');
    const { code, err } = await team('close');
    assert.equal(code, 1);
    assert.match(err, /of ticket 01 has commits that are not in feat\/f\n {2}fix: team dispatch builder --ticket 01 --feature f/);
    assert.deepEqual(await closed(repo), []);
  }));

void test('--remove-worktree: refused over uncommitted work or from inside a ticket worktree, before anything is removed', () =>
  onRepo(['01', '02'], async (repo) => {
    const { team, teamIn, worktree, removed } = repo;
    await both(repo);
    const inside = await teamIn(worktree('02'), 'close', removeFlag);
    assert.match(inside.err, /runs inside a worktree it would remove: .*f-02\n {2}fix: run team close --feature f from the main checkout\n/);
    await writeFile(join(worktree('02'), 'two.txt'), 'changed');
    await writeFile(join(worktree('02'), 'new.txt'), 'new');
    const dirty = await team('close', removeFlag);
    assert.equal(dirty.code, 1);
    assert.match(dirty.err, /f-02 has uncommitted changes: M two\.txt, \?\? new\.txt\n {2}fix: commit or discard them there/);
    assert.deepEqual([removed, await closed(repo)], [[], []]);
    assert.equal((await team('close')).code, 0);
  }));

void test('a worktree gone after its merge leaves nothing to check or remove', () =>
  onRepo(['01'], async (repo) => {
    const { dir, pass, approveGate2, team, worktree, removed } = repo;
    await pass('01', 'one.txt');
    await approveGate2();
    await rm(worktree('01'), { recursive: true });
    await git(dir, 'worktree', 'prune');
    const done = await team('close', removeFlag);
    assert.equal(done.code, 0, done.err);
    assert.match(done.out, /no ticket worktree to remove/);
    assert.deepEqual(removed, []);
  }));

void test('a removal Orca only started records nothing; closing again finishes', () =>
  onRepo(['01'], async (repo) => {
    const { dir, pass, approveGate2, team, removeWith } = repo;
    await pass('01', 'one.txt');
    await approveGate2();
    const orca = join(dir, '.git', 'orca');
    const answer = (result: unknown) => writeFile(orca, `#!/bin/sh\necho '${JSON.stringify({ ok: true, result })}'\n`, { mode: 0o755 });
    removeWith((path, force) => orcaCli(orca).removeWorktree(path, force));
    await answer({ removed: false, removing: true, stopsCaller: true });
    const early = await team('close', removeFlag);
    assert.deepEqual({ code: early.code, out: early.out }, { code: 1, out: '' });
    assert.match(early.err, /f-01 is not removed yet: Orca is still removing it.*nothing was recorded/);
    assert.deepEqual(await closed(repo), []);

    await answer({ removed: true });
    assert.equal((await team('close', removeFlag)).code, 0);
    assert.equal((await closed(repo))[0].data.worktree_removed, true);
  }));

void test('hooks run in the main checkout, also for a command run in a ticket worktree', () =>
  onRepo(
    ['01'],
    async ({ dir, pass, approveGate2, teamIn, worktree }) => {
      await pass('01', 'one.txt');
      await approveGate2();
      const scripts = join(dir, '.team', 'scripts');
      await mkdir(scripts, { recursive: true });
      await writeFile(join(scripts, 'done'), '#!/bin/sh\ncat > event.json\npwd -P > cwd\n');
      await chmod(join(scripts, 'done'), 0o755);
      const { code, err } = await teamIn(worktree('01'), 'close');
      assert.deepEqual({ code, err }, { code: 0, err: '' });
      assert.equal((await readFile(join(dir, 'cwd'), 'utf8')).trim(), await realpath(dir));
      assert.equal((JSON.parse(await readFile(join(dir, 'event.json'), 'utf8')) as { type: string }).type, closedType);
      await assert.rejects(access(join(worktree('01'), 'cwd')));
    },
    { hooks: { [closedType]: ['.team/scripts/done'] } },
  ));

const tracked = async (work: (run: Team) => Promise<void>, policies: ProjectConfig['policies'] = {}) =>
  onFeature(
    async (run) => {
      await run.record({ type: 'tickets.planned', data: { tickets: [{ no: 1, slug: 'api', path: 't/01-api.md', blocked_by: [] }] } });
      await approveGate2(run);
      await work(run);
    },
    { config: { tracker: { createIn: 'p' }, policies } },
  );

const pendingWarning = 'tracker ops are pending: create:01';

const pendingFix = 'team tracker pending --feature f';

void test('close warns while tracker ops are pending, and they stay doable on the closed Run', async () => {
  await tracked(async (run) => {
    const closed = await run.team('close');
    assert.equal(closed.code, 0);
    assert.match(closed.err, new RegExp(`${pendingWarning}\n {2}fix: ${pendingFix}\n`));
    assert.equal((await closedEvents(run)).length, 1);
    assert.match((await run.team('tracker', 'pending', '--feature', 'f')).out, /^create:01\n/);
    const done = await run.team('tracker', 'done', 'create:01', '--feature', 'f', '--task', 'T1');
    assert.equal(done.code, 0, done.err);
    assert.deepEqual((await run.record()).at(-1)?.data, { op: 'create:01', task_id: 'T1' });
    const linked = await run.team('tracker', 'link', '01', 'T2', '--feature', 'f');
    assert.equal(linked.code, 0, linked.err);
    assert.equal((await run.team('tracker', 'pending', '--feature', 'f')).out, 'no tracker op is pending\n');
  });
  await tracked(async (run) => {
    await run.team('tracker', 'done', 'create:01', '--task', 'T1');
    assert.deepEqual([(await run.team('close')).err, (await closedEvents(run)).length], ['', 1]);
  });
});

void test('tracker-pending set to deny refuses close until overridden; off says nothing', async () => {
  await tracked(
    async (run) => {
      const before = await run.record();
      const denied = await run.team('close');
      assert.equal(denied.code, 1);
      assert.match(denied.err, new RegExp(`${pendingWarning}\n {2}fix: ${pendingFix}, or --override tracker-pending --because`));
      assert.deepEqual(await run.record(), before);
      assert.equal((await run.team('close', overrideFlag, 'tracker-pending', '--because', 'Jizen is down')).code, 0);
      assert.deepEqual((await run.record()).at(-1)?.data, { policy: 'tracker-pending', because: 'Jizen is down', command: 'close' });
    },
    { 'tracker-pending': 'deny' },
  );
  await tracked(
    async (run) => {
      assert.deepEqual([(await run.team('close')).err, (await closedEvents(run)).length], ['', 1]);
    },
    { 'tracker-pending': 'off' },
  );
});
