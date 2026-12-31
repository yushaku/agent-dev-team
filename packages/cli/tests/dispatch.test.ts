// `team dispatch` from argv to the Orca calls and the recorded event.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { ProjectConfig } from '../domain/config.ts';
import type { WorkerLaunch } from '../domain/plan.ts';
import { onFeature, type Result, type Team } from './on-feature.ts';

const work = { agent: 'claude', model: 'sonnet', effort: 'medium' };
const config: Partial<ProjectConfig> = {
  catalog: { 'claude-work': work, plain: { agent: 'pi' } },
  tiers: { fast: ['plain'], work: ['claude-work'], top: [] },
  roles: {
    builder: { tier: 'work', skill: 'team-builder' },
    reviewer: { tier: 'top', skill: 'team-reviewer', reviews: 'builder' },
    qc: { tier: 'fast', skill: 'qc', reviews: 'builder' },
    'support-engineer': { tier: 'work', skill: 'team-support-engineer' },
  },
};
const changes = 'changes requested';
const newTicket = 't/03-docs.md';
const firstTicket = './t/01-api.md';
const secondTicket = '/abs/02-ui.md';
const material = 'm.md';
const gate1 = 'gate1';
const endTurn = 'nothing to do; end the turn\n';
const reviewFirst = 'team dispatch reviewer --ticket 01 --feature f\n';
const reportType = 'report.submitted';
const dispatchType = 'task.dispatched';
const hung = 'it hung';
const perTicket = 'one-task-per-ticket';
const override = '--override';
/** Where the feature branch is when ticket 01 starts, as the fake Git reads it. */
const start = 'start:0';
const newWorktree = { newChild: 'f-01', base: start };

/** `followUp` is the Dispatch whose session took it; `launch` the new worker otherwise. */
type Sent = { readonly title: string; readonly spec: string; readonly launch?: WorkerLaunch; readonly followUp?: string };
type Run = Team & {
  /** What Orca got, oldest first; its nth Task is `task_<n>`. */
  readonly sent: Sent[];
  readonly dispatch: (role: string, ticket: string, ...flags: string[]) => Promise<Result>;
  /** The report on the latest Task. */
  readonly report: (verdict: string, commit?: string) => Promise<unknown>;
};

const openGate = (team: Team['team'], gate: string): Promise<Result> => team('gate', 'open', gate, '--material', material);

const resolvePlan = (team: Team['team'], ...tickets: string[]): Promise<Result> =>
  team('gate', 'resolve', gate1, '--approve', '--answer', 'ok', ...tickets.flatMap((ticket) => ['--ticket', ticket]));

async function approvePlan(team: Team['team'], ...tickets: string[]): Promise<void> {
  await openGate(team, gate1);
  await resolvePlan(team, ...tickets);
}

async function rejectGate2(team: Team['team'], answer: string): Promise<void> {
  await openGate(team, 'gate2');
  await team('gate', 'resolve', 'gate2', '--reject', '--answer', answer);
}

/** Gate 1 approved with tickets 01 and 02, where 02 waits for 01. */
const onPlan = (body: (run: Run) => Promise<void>, options: Partial<ProjectConfig> = {}): Promise<void> => {
  const sent: Sent[] = [];
  /** The feature branch's commit: it moves once each new worktree exists, as a fast worker or a close would. */
  let worktrees = 0;
  const orca = {
    createTask: (_run: string, title: string, spec: string) => Promise.resolve(`task_${String(sent.push({ title, spec }))}`),
    startWorker: (_run: string, taskId: string, launch: WorkerLaunch) => {
      sent[sent.length - 1] = { ...sent[sent.length - 1], launch };
      const { worktree } = launch;
      worktrees += 'newChild' in worktree ? 1 : 0;
      return Promise.resolve({ dispatchId: `ctx_of_${taskId}`, workspace: 'path' in worktree ? worktree.path : `/w/${worktree.newChild}` });
    },
    followUp: (_run: string, followUp: string, title: string, spec: string) => {
      const taskId = `task_${String(sent.push({ title, spec, followUp }))}`;
      return Promise.resolve({ taskId, dispatchId: `ctx_of_${taskId}` });
    },
  };
  const git = { commit: () => Promise.resolve(`start:${String(worktrees)}`) };
  return onFeature(
    async (team) => {
      await approvePlan(team.team, firstTicket, `${secondTicket}:01`);
      const report: Run['report'] = (verdict, commit) => {
        const task = String(sent.length);
        const data = { orca_task_id: `task_${task}`, verdict, report_path: `r${task}.md`, ...(commit && { commit }) };
        return team.record({ type: reportType, data });
      };
      await body({ ...team, sent, report, dispatch: (role, ticket, ...flags) => team.team('dispatch', role, '--ticket', ticket, ...flags) });
    },
    { config: { ...config, ...options }, orca, git },
  );
};

async function sendAndReport(run: Run, role: string, ticket: string, verdict: string, commit?: string): Promise<void> {
  const done = await run.dispatch(role, ticket);
  assert.deepEqual({ code: done.code, err: done.err }, { code: 0, err: '' });
  await run.report(verdict, commit);
}
const latest = async ({ record }: Run) => (await record()).at(-1);
const specOf = ({ sent }: Run): string => sent.at(-1)?.spec ?? '';

void test('builder, round 1: a new worktree, the recorded event, the pick and next', () =>
  onPlan(async (run) => {
    assert.deepEqual(await run.dispatch('builder', '1'), {
      code: 0,
      out: 'recorded task.dispatched #5\nbuilder on claude-work (tier work)\nnothing to do; end the turn\n',
      err: '',
    });
    const event = await latest(run);
    assert.equal(event?.idemKey, 'task:f:01:builder:1:1');
    assert.deepEqual(event.data, {
      ticket: '01',
      role: 'builder',
      round: 1,
      attempt: 1,
      orca_task_id: 'task_1',
      dispatch_id: 'ctx_of_task_1',
      catalog: 'claude-work',
      agent: work.agent,
      model: work.model,
      tier: 'work',
      workspace: '/w/f-01',
      start_commit: start,
    });
    assert.equal(run.sent[0].title, '01 builder r1: api');
    assert.deepEqual(run.sent[0].launch, { worktree: newWorktree, ...work });
    assert.equal(
      specOf(run),
      `# Ticket 01: builder, round 1

- Role: builder. Load the skill \`/skills/team-builder/SKILL.md\` before you start. Where it differs from this Task, this Task wins.
- Ticket: \`${run.dir}/t/01-api.md\`. Read it in full.
- Round: 1.

## Work

Do your role's part of the ticket. Commit code changes on this worktree's branch.

## Report

Write \`.team/f/reports/01-builder-r1.md\` in this worktree: what you did, the evidence, what is left. Do not commit it.

## Finish

Run this from this worktree, once:

\`\`\`sh
/bin/team submit --feature f --ticket 01 --role builder --round 1 --attempt 1 --verdict <verdict> --report .team/f/reports/01-builder-r1.md [--commit <sha>]
\`\`\`

- \`<verdict>\` is one of: implemented, partial, blocked, failed.
- \`--commit\` is your last commit; leave it out when you made none.
- It reports to the Orchestrator for you: do not send worker_done yourself.
`,
    );
  }));

void test('reviewer: the same worktree, what to review, and the fallback in event and output', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    const { out, err } = await run.dispatch('reviewer', '01');
    assert.equal(err, '');
    assert.match(out, /^reviewer on claude-work \(tier work, fallback from top\)$/m);
    assert.equal((await latest(run))?.data.fallback, true);
    assert.deepEqual(run.sent[1].launch?.worktree, { path: '/w/f-01' });
    const spec = specOf(run);
    assert.ok(spec.includes(`- Report: \`r1.md\`.\n- Commit: \`c1\`.\n- Range: \`${start}..c1\` (\`git log ${start}..c1\`, \`git diff ${start}...c1\`)`), spec);
    assert.match(spec, /--role reviewer --round 1 --attempt 1 --verdict <verdict> --report \.team\/f\/reports\/01-reviewer-r1\.md --commit c1\n/);
    assert.match(spec, /one of: pass, 'changes requested', inconclusive\./);
  }));

void test('a fix round names the review to fix, also when it is retried', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', changes, 'c1');
    await sendAndReport(run, 'builder', '01', 'blocked');
    assert.equal(run.sent[2].title, '01 builder r2: api');
    assert.match(specOf(run), /asked for changes: `r2\.md`[^]*01-builder-r2\.md/);
    await sendAndReport(run, 'builder', '01', 'implemented', 'c2');
    assert.match(specOf(run), /asked for changes: `r2\.md`/);
    assert.equal((await run.record()).at(-2)?.idemKey, 'task:f:01:builder:2:2');
    await run.dispatch('reviewer', '01');
    assert.match(specOf(run), /Range: `start:0\.\.c2`/);
  }));

void test('a note overrules the review for the builder in its old session, the reviewer after it and a new worker; a later one is added', () =>
  onPlan(async (run) => {
    const decided = "## Orchestrator's decisions";
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    assert.ok(!specOf(run).includes(decided));
    await sendAndReport(run, 'reviewer', '01', changes, 'c1');
    const { code } = await run.dispatch('builder', '01', '--note', 'Fix F2.\nF1 stays: it is out of scope.');
    assert.equal(code, 0);
    assert.equal(run.sent[2].followUp, 'ctx_of_task_1');
    assert.equal((await latest(run))?.data.note, 'Fix F2.\nF1 stays: it is out of scope.');
    assert.match(specOf(run), /Read it again: it may have changed since\./);
    const first = '\n1. Fix F2.\n   F1 stays: it is out of scope.\n';
    assert.ok(specOf(run).includes(decided) && specOf(run).includes(first), specOf(run));
    await run.report('implemented', 'c2');
    await sendAndReport(run, 'reviewer', '01', changes, 'c2');
    assert.ok(specOf(run).includes(first), specOf(run));
    await run.dispatch('builder', '01', '--fresh', '--note', 'Drop F3.');
    assert.ok(specOf(run).includes(`${first}2. Drop F3.\n`), specOf(run));
  }));

void test('a note stays with its ticket, and an empty one is refused', () =>
  onPlan(async (run) => {
    const empty = await run.dispatch('builder', '01', '--note', ' ');
    assert.deepEqual(empty, { code: 1, out: '', err: 'team: --note is empty\n  fix: --note "<what you decided>"\n' });
    assert.equal(run.sent.length, 0);
    await run.dispatch('builder', '01', '--note', 'only for 01');
    await run.report('implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass', 'c1');
    await run.team('integrate', '--ticket', '01');
    await run.dispatch('builder', '02');
    assert.doesNotMatch(specOf(run), /only for 01/);
  }));

void test('a retry writes its own report file: a late write of the replaced attempt leaves it alone', () =>
  onPlan(async (run) => {
    await run.dispatch('builder', '01');
    await run.dispatch('builder', '01', override, perTicket, '--because', hung);
    const [first, second] = run.sent.map(({ spec }) => join(run.dir, /--report (\S+)/.exec(spec)?.[1] ?? 'none'));
    await mkdir(dirname(first), { recursive: true });
    await writeFile(second, 'replacement');
    await writeFile(first, 'late');
    assert.deepEqual([await readFile(first, 'utf8'), await readFile(second, 'utf8')], ['late', 'replacement']);
  }));

void test('attempts count per ticket, role and round', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'failed');
    await sendAndReport(run, 'builder', '01', 'implemented');
    assert.equal((await run.record()).at(-2)?.data.attempt, 2);
    await run.dispatch('reviewer', '01');
    assert.equal((await latest(run))?.data.attempt, 1);
    assert.match(specOf(run), /none was reported; review `HEAD`.\n- Range: `start:0\.\.HEAD`/);
  }));

void test("a review covers the ticket's own branch, also on rework after a pass", () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass');
    // `record` reports without `team submit`, which would have merged it.
    await run.team('integrate', '--ticket', '01');
    await sendAndReport(run, 'builder', '02', 'implemented', 'c2');
    await sendAndReport(run, 'reviewer', '02', 'pass', 'c2');
    assert.match(specOf(run), /Range: `start:1\.\.c2`/);
    await rejectGate2(run.team, 'no\nnot yet');
    await sendAndReport(run, 'builder', '01', 'implemented', 'c3');
    assert.match(specOf(run), /The PO rejected gate 2\. .*:\n\n> no\n> not yet\n\nCommit/);
    await run.dispatch('reviewer', '01');
    assert.match(specOf(run), /Range: `start:0\.\.c3`/);
  }));

void test('the answer to a rejected gate2 stays with every builder until a new plan', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass', 'c1');
    await rejectGate2(run.team, 'wrong colour');
    await sendAndReport(run, 'builder', '01', 'implemented', 'c2');
    await sendAndReport(run, 'reviewer', '01', changes, 'c2');
    assert.doesNotMatch(specOf(run), /wrong colour/);
    await sendAndReport(run, 'builder', '01', 'implemented', 'c3');
    assert.match(specOf(run), /> wrong colour\n\nThe review asked for changes: `r4\.md`/);
    await approvePlan(run.team, newTicket);
    await run.dispatch('builder', '03');
    assert.match(specOf(run), /Do your role's part/);
  }));

void test("a rejected gate2 goes to the session of the ticket's last builder, and the re-review to the last reviewer's", () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass', 'c1');
    await rejectGate2(run.team, 'the button is too small');
    const { code, out, err } = await run.dispatch('builder', '01');
    assert.deepEqual({ code, err }, { code: 0, err: '' });
    assert.match(out, /^in the session of ctx_of_task_1, the last builder there \(--fresh for a new worker\)$/m);
    assert.deepEqual(run.sent[2], { ...run.sent[2], title: '01 builder r1: api', followUp: 'ctx_of_task_1' });
    assert.equal(run.sent[2].launch, undefined);
    const spec = specOf(run);
    assert.ok(spec.startsWith('# Ticket 01: builder, round 1\n\n- More work on the same ticket, in the same role.'), spec);
    assert.doesNotMatch(spec, /Read it in full/);
    assert.match(spec, /> the button is too small\n[^]*--attempt 2 /);
    const event = await latest(run);
    assert.deepEqual(
      [event?.data.orca_task_id, event?.data.dispatch_id, event?.data.workspace, event?.data.follow_up_of, 'start_commit' in (event?.data ?? {})],
      ['task_3', 'ctx_of_task_3', '/w/f-01', 'ctx_of_task_1', false],
    );
    await run.report('implemented', 'c2');
    await run.dispatch('reviewer', '01');
    assert.equal(run.sent[3].followUp, 'ctx_of_task_2');
    assert.match(specOf(run), /Range: `start:0\.\.c2`/);
  }));

void test('a new worker in the same worktree: --fresh, another alias, or the last worker still out', () =>
  onPlan(async (run) => {
    const launched = () => run.sent.at(-1)?.launch?.worktree;
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', changes, 'c1');
    await run.dispatch('builder', '01', '--fresh');
    assert.deepEqual(launched(), { path: '/w/f-01' });
    assert.equal('follow_up_of' in ((await latest(run))?.data ?? {}), false);
    await run.report('implemented', 'c2');
    await sendAndReport(run, 'reviewer', '01', changes, 'c2');
    await run.dispatch('builder', '01', '--catalog', 'plain');
    assert.deepEqual(launched(), { path: '/w/f-01' });
    await run.dispatch('builder', '01', override, perTicket, '--because', hung);
    assert.deepEqual(launched(), { path: '/w/f-01' });
    assert.equal(
      run.sent.some(({ title, followUp }) => title.includes('builder') && followUp),
      false,
    );
  }));

void test('--catalog is recorded without a tier, and an entry without a model leaves it to the agent', () =>
  onPlan(async (run) => {
    const { out } = await run.dispatch('builder', '01', '--catalog', 'plain');
    assert.match(out, /^builder on plain \(--catalog\)$/m);
    const data = (await latest(run))?.data ?? {};
    assert.deepEqual([data.catalog, 'tier' in data], ['plain', false]);
    assert.deepEqual(run.sent[0].launch, { worktree: newWorktree, agent: 'pi' });
  }));

const refusals: readonly (readonly [string, string[], RegExp])[] = [
  ['a ticket outside the plan', ['builder', '--ticket', '07'], /ticket 07 is not in the plan\n {2}fix: --ticket with one of: 01, 02/],
  ['an unknown role', ['designer', '--ticket', '01'], /role "designer" is unknown/],
  ['an unknown role with --catalog', ['designer', '--ticket', '01', '--catalog', 'plain'], /role "designer" is unknown/],
  ['no alias to pick', ['builder', '--ticket', '01', '--tier', 'top'], /tier "top" has no enabled catalog alias/],
  ['a feature without a Run', ['builder', '--ticket', '01', '--feature', 'other'], /feature "other" has no Run\n {2}fix: team init other --objective/],
];
for (const [name, argv, message] of refusals) {
  void test(`refused, nothing sent or recorded: ${name}`, () =>
    onPlan(async (run) => {
      const { code, err } = await run.team('dispatch', ...argv);
      assert.equal(code, 1);
      assert.match(err, message);
      assert.equal(run.sent.length, 0);
      assert.equal((await run.record()).length, 4);
    }));
}

void test('refused before a plan is approved', () =>
  onFeature(async ({ team }) => {
    assert.match((await team('dispatch', 'builder', '--ticket', '01')).err, /not in the plan\n {2}fix: approve a plan first/);
  }));

void test('one-task-per-ticket denies a second Task of the ticket, and can be overridden', () =>
  onPlan(async (run) => {
    await run.dispatch('builder', '01');
    const { code, err } = await run.dispatch('reviewer', '01');
    assert.equal(code, 1);
    assert.match(err, /a worker still has task_1 \(ticket 01, builder\).*\n.*--override one-task-per-ticket --because/);
    assert.equal(run.sent.length, 1);
    assert.equal((await run.dispatch('builder', '01', override, perTicket, '--because', 'it died')).code, 0);
    assert.equal((await run.record()).at(-2)?.data.attempt, 2);
  }));

const overLimit = 'max-concurrent-agents';

void test('the worktree and the agent limit are overridden each on its own; a replaced worker counts until it ends or reports', () =>
  onPlan(
    async (run) => {
      await approvePlan(run.team, firstTicket, secondTicket);
      await run.dispatch('builder', '01');
      const why = ['--because', hung];
      const onlyTicket = await run.dispatch('builder', '01', override, perTicket, ...why);
      assert.deepEqual([onlyTicket.code, /workers out: 1, the limit is 1/.test(onlyTicket.err)], [1, true]);
      const onlyLimit = await run.dispatch('builder', '01', override, overLimit, ...why);
      assert.deepEqual([onlyLimit.code, /a worker still has task_1/.test(onlyLimit.err)], [1, true]);
      assert.equal(run.sent.length, 1);
      assert.equal((await run.dispatch('builder', '01', override, perTicket, override, overLimit, ...why)).code, 0);
      // The replacement reports; its predecessor has not.
      await run.report('implemented', 'c1');
      assert.equal((await run.team('next')).out, endTurn);
      assert.match((await run.dispatch('builder', '02')).err, /workers out: 1, the limit is 1/);
      assert.match((await run.dispatch('reviewer', '01', override, overLimit, ...why)).err, /a worker still has task_1/);
    },
    { maxAgents: 1 },
  ));

/** Tickets 01 and 02 as an older CLI built them: one worktree for both, no recorded start. */
const sharedWorktree = (run: Run) =>
  run.record(
    ...['01', '02'].flatMap((ticket): Parameters<Run['record']> => [
      {
        type: dispatchType,
        data: { ticket, role: 'builder', round: 1, attempt: 1, orca_task_id: `old_${ticket}`, dispatch_id: 'd', catalog: 'plain', workspace: '/old' },
      },
      { type: reportType, data: { orca_task_id: `old_${ticket}`, verdict: 'implemented', report_path: 'r.md', commit: `c${ticket}` } },
    ]),
  );

void test('tickets an older CLI put in one worktree take one worker at a time', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, firstTicket, secondTicket);
    await sharedWorktree(run);
    const next = async () => (await run.team('next')).out;
    assert.equal(await next(), reviewFirst);
    assert.equal((await run.dispatch('reviewer', '01')).out.endsWith(endTurn), true);
    const { code, err } = await run.dispatch('reviewer', '02');
    assert.equal(code, 1);
    assert.match(err, /a worker still has task_1 .*in \/old, where ticket 02 works too.*\n.*--override one-task-per-ticket/);
    assert.equal(run.sent.length, 1);
    await run.report('pass');
    assert.equal(await next(), 'team dispatch reviewer --ticket 02 --feature f\n');
  }));

void test('a ticket with no recorded start gets no range in its place', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, firstTicket, secondTicket);
    await sharedWorktree(run);
    await run.dispatch('reviewer', '01');
    assert.match(specOf(run), /- Range: up to `c01`; where this ticket started was not recorded\./);
    assert.doesNotMatch(specOf(run), /\.\.c01/);
    assert.equal('start_commit' in ((await latest(run))?.data ?? {}), false);
  }));

void test('a branch with no commit to start from: nothing is sent or recorded', () => {
  const git = { commit: () => Promise.resolve(undefined) };
  return onFeature(
    async ({ team, record }) => {
      await approvePlan(team, '01-api.md');
      const { code, err } = await team('dispatch', 'builder', '--ticket', '01');
      assert.equal(code, 1);
      assert.match(err, /no commit for branch "feat\/f"; nothing was started\n {2}fix:/);
      assert.equal((await record()).length, 4);
    },
    { config, git },
  );
});

const threeTickets = ['01-api.md', '02-ui.md', '03-docs.md'];

/** One builder each, one after the other, as an Orchestrator sends them. */
async function buildThree(run: Run): Promise<void> {
  assert.equal((await run.dispatch('builder', '01')).code, 0);
  assert.equal((await run.dispatch('builder', '02')).code, 0);
  assert.equal((await run.dispatch('builder', '03')).code, 0);
}

void test('independent tickets run at once, each in its own worktree and reviewed on its own range', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, ...threeTickets);
    assert.equal((await run.team('next')).out, ['01', '02', '03'].map((no) => `team dispatch builder --ticket ${no} --feature f\n`).join(''));
    await buildThree(run);
    assert.deepEqual(
      run.sent.map(({ launch }) => launch?.worktree),
      ['f-01', 'f-02', 'f-03'].map((newChild, started) => ({ newChild, base: `start:${String(started)}` })),
    );
    // They report in another order than they started.
    await run.record(
      ...[2, 3, 1].map((no): Parameters<Run['record']>[number] => ({
        type: reportType,
        data: { orca_task_id: `task_${String(no)}`, verdict: 'implemented', report_path: 'r.md', commit: `c${String(no)}` },
      })),
    );
    const reviewed = async (no: number): Promise<void> => {
      await run.dispatch('reviewer', `0${String(no)}`);
      assert.deepEqual(run.sent.at(-1)?.launch?.worktree, { path: `/w/f-0${String(no)}` });
      assert.ok(specOf(run).includes(`Range: \`start:${String(no - 1)}..c${String(no)}\``), specOf(run));
    };
    await reviewed(1);
    await reviewed(2);
    await reviewed(3);
  }));

void test('a branch that advances while the Task is created moves neither the start of the worktree nor the review range', () => {
  let head = 'A';
  const launches: WorkerLaunch[] = [];
  const specs: string[] = [];
  const orca = {
    createTask: (_run: string, _title: string, spec: string) => {
      head = 'B';
      return Promise.resolve(`task_${String(specs.push(spec))}`);
    },
    startWorker: (_run: string, taskId: string, launch: WorkerLaunch) => {
      launches.push(launch);
      return Promise.resolve({ dispatchId: `ctx_of_${taskId}`, workspace: '/w/f-01' });
    },
  };
  return onFeature(
    async ({ team, record }) => {
      await approvePlan(team, firstTicket);
      await team('dispatch', 'builder', '--ticket', '01');
      assert.deepEqual(launches[0].worktree, { newChild: 'f-01', base: 'A' });
      await record({ type: reportType, data: { orca_task_id: 'task_1', verdict: 'implemented', report_path: 'r.md', commit: 'C' } });
      await team('dispatch', 'reviewer', '--ticket', '01');
      assert.ok(specs[1].includes('Range: `A..C`'), specs[1]);
    },
    { config, orca, git: { commit: () => Promise.resolve(head) } },
  );
});

void test('max-concurrent-agents: next offers only the free slots, one more dispatch is refused and can be overridden', () =>
  onPlan(
    async (run) => {
      await approvePlan(run.team, ...threeTickets, '04-cli.md');
      const next = async () => (await run.team('next')).out;
      assert.equal(await next(), 'team dispatch builder --ticket 01 --feature f\nteam dispatch builder --ticket 02 --feature f\n');
      await run.dispatch('builder', '01');
      assert.equal(await next(), 'team dispatch builder --ticket 02 --feature f\n');
      await run.dispatch('builder', '02');
      assert.equal(await next(), endTurn);
      const { code, err } = await run.dispatch('builder', '03');
      assert.equal(code, 1);
      assert.match(err, /workers out: 2, the limit is 2.*\n.*--override max-concurrent-agents --because/);
      assert.equal(run.sent.length, 2);
      assert.equal((await run.dispatch('builder', '03', override, 'max-concurrent-agents', '--because', 'urgent')).code, 0);
    },
    { maxAgents: 2 },
  ));

void test('the default limit is three: a fourth ticket is refused', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, ...threeTickets, '04-cli.md');
    await buildThree(run);
    assert.match((await run.dispatch('builder', '04')).err, /workers out: 3, the limit is 3/);
  }));

void test('the worker of a ticket the new plan dropped still counts, until it reports', () =>
  onPlan(
    async (run) => {
      await run.dispatch('builder', '01');
      await approvePlan(run.team, newTicket);
      assert.equal((await run.team('next')).out, endTurn);
      assert.match((await run.dispatch('builder', '03')).err, /workers out: 1, the limit is 1/);
      await run.report('partial');
      assert.equal((await run.team('next')).out, 'team dispatch builder --ticket 03 --feature f\n');
      assert.equal((await run.dispatch('builder', '03')).code, 0);
    },
    { maxAgents: 1 },
  ));

void test('a re-scope opened while a worker is out stays listed until the PO answers', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, firstTicket, secondTicket);
    await sendAndReport(run, 'builder', '01', 'blocked');
    await run.dispatch('builder', '02');
    const next = async () => (await run.team('next')).out;
    assert.match(await next(), /^decide on ticket 01 .*team gate open gate1 --feature f --material <spec>.*\n$/);
    const opened = await openGate(run.team, gate1);
    const waiting = /^wait for the PO, then: team gate resolve gate1 --feature f .*\n$/;
    assert.match(await next(), waiting);
    assert.ok(opened.out.endsWith(await next()));
    const resolved = await resolvePlan(run.team, secondTicket, newTicket);
    assert.equal(resolved.code, 0);
    assert.equal(await next(), 'team dispatch builder --ticket 03 --feature f\n');
    await run.report('implemented', 'c1');
    assert.equal(await next(), 'team dispatch reviewer --ticket 02 --feature f\nteam dispatch builder --ticket 03 --feature f\n');
  }));

void test('the wake loop: a dispatch leaves the other ready ticket listed, and its report adds the review', () =>
  onPlan(async (run) => {
    await approvePlan(run.team, firstTicket, secondTicket);
    const next = async () => (await run.team('next')).out;
    assert.equal(await next(), 'team dispatch builder --ticket 01 --feature f\nteam dispatch builder --ticket 02 --feature f\n');
    assert.match((await run.dispatch('builder', '01')).out, /\nteam dispatch builder --ticket 02 --feature f\n$/);
    assert.equal(await next(), 'team dispatch builder --ticket 02 --feature f\n');
    await run.report('implemented', 'c1');
    assert.equal(await next(), 'team dispatch reviewer --ticket 01 --feature f\nteam dispatch builder --ticket 02 --feature f\n');
  }));

void test('ticket-blocked refuses to start a ticket before its blockers, unless overridden', () =>
  onPlan(async (run) => {
    const early = await run.dispatch('builder', '02');
    assert.equal(early.code, 1);
    assert.match(early.err, /ticket 02 is blocked by tickets that have not passed and merged: 01\n {2}fix: .*--override ticket-blocked/);
    assert.deepEqual(run.sent, []);
    const forced = await run.team('dispatch', 'builder', '--ticket', '02', '--override', 'ticket-blocked', '--because', 'independent');
    assert.equal(forced.code, 0, forced.err);
  }));

void test('review-without-build warns for every role that reviews', () =>
  onPlan(async (run) => {
    const early = await run.dispatch('reviewer', '01');
    assert.equal(early.code, 0);
    assert.match(early.err, /\[review-without-build\] ticket 01 has no new builder work to review: nothing was reported/);
    assert.match(specOf(run), /Report: none was submitted/);
    await run.report('inconclusive');
    await sendAndReport(run, 'reviewer', '01', 'pass');
    assert.match((await run.dispatch('reviewer', '01')).err, /the latest report is reviewer: pass/);
  }));

void test('review-without-build: a second check of the same build is fine, a check after changes requested is not', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass');
    await sendAndReport(run, 'qc', '01', changes);
    assert.match((await run.dispatch('reviewer', '01')).err, /\[review-without-build\]/);
  }));

void test('a build passes only when every check passed: the fix round lists each review, the range keeps the ticket', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', 'pass', 'c1');
    await sendAndReport(run, 'qc', '01', changes, 'c1');
    await sendAndReport(run, 'builder', '01', 'implemented', 'c2');
    assert.match(specOf(run), /asked for changes: `r3\.md`\./);
    await run.dispatch('reviewer', '01');
    assert.match(specOf(run), /Range: `start:0\.\.c2`/);
    await run.report(changes, 'c2');
    await run.dispatch('builder', '01');
    assert.match(specOf(run), /asked for changes: `r5\.md`\./);
  }));

void test('two checks asking for changes are both listed for the builder', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'reviewer', '01', changes, 'c1');
    assert.equal((await run.dispatch('qc', '01')).code, 0);
    await run.report(changes, 'c1');
    await run.dispatch('builder', '01');
    assert.match(specOf(run), /asked for changes: `r2\.md`, `r3\.md`\./);
  }));

void test('review-without-build: retrying inconclusive is fine, unless another check asked for changes', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'qc', '01', 'inconclusive');
    const retry = await run.dispatch('qc', '01');
    assert.doesNotMatch(retry.err, /review-without-build/);
    await run.report('inconclusive');
    await sendAndReport(run, 'reviewer', '01', changes);
    assert.match((await run.dispatch('qc', '01')).err, /\[review-without-build\]/);
  }));

void test('a report of a role that does not check leaves the build to review', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await sendAndReport(run, 'support-engineer', '01', 'implemented');
    assert.match((await run.team('status')).out, /team dispatch reviewer --ticket 01 --feature f/);
    assert.doesNotMatch((await run.dispatch('reviewer', '01')).err, /review-without-build/);
  }));

void test('a long ticket slug is cut to 40 characters in the Task title', () => {
  const titles: string[] = [];
  const orca = {
    createTask: (_run: string, title: string) => {
      titles.push(title);
      return Promise.resolve('task_1');
    },
    startWorker: () => Promise.resolve({ dispatchId: 'ctx_1', workspace: '/w/f' }),
  };
  return onFeature(
    async ({ team }) => {
      await approvePlan(team, '01-export-orders-as-csv-with-filters-and-pagination-support.md');
      assert.equal((await team('dispatch', 'builder', '--ticket', '01')).code, 0);
      assert.deepEqual(titles, ['01 builder r1: export-orders-as-csv-with-filters-and…']);
    },
    { config, orca },
  );
});

void test('a worker that does not start leaves no event', () =>
  onFeature(
    async ({ team, record }) => {
      await approvePlan(team, '01-api.md');
      const { code, err } = await team('dispatch', 'builder', '--ticket', '01');
      assert.deepEqual({ code, err }, { code: 1, err: 'team: no worker\n' });
      assert.equal((await record()).length, 4);
    },
    { config, orca: { createTask: () => Promise.resolve('task_1'), startWorker: () => Promise.reject(new Error('no worker')) } },
  ));

void test('a session Orca will not reopen leaves no event, and the fix is a new worker', () =>
  onFeature(
    async ({ team, record }) => {
      await approvePlan(team, '01-api.md');
      await team('dispatch', 'builder', '--ticket', '01');
      await record({ type: reportType, data: { orca_task_id: 'task_1', verdict: 'blocked', report_path: 'r.md' } });
      const { code, err } = await team('dispatch', 'builder', '--ticket', '01');
      assert.deepEqual({ code, err }, { code: 1, err: 'team: gone; nothing was started\n  fix: team dispatch builder --ticket 01 --feature f --fresh\n' });
      assert.equal((await record()).length, 6);
      assert.equal((await team('dispatch', 'builder', '--ticket', '01', '--fresh')).code, 0);
    },
    {
      config,
      orca: {
        createTask: () => Promise.resolve('task_1'),
        startWorker: () => Promise.resolve({ dispatchId: 'ctx_1', workspace: '/w/f-01' }),
        followUp: () => Promise.reject(new Error('gone')),
      },
    },
  ));

/** Gate 1 approved with ticket 01; `during` runs while Orca starts the worker. */
const whileStarting = (during: (team: Team) => Promise<unknown>, body: (team: Team, result: Result) => Promise<void>): Promise<void> => {
  let inside: () => Promise<unknown> = () => Promise.resolve();
  const orca = {
    createTask: () => Promise.resolve('task_1'),
    startWorker: async () => {
      await inside();
      return { dispatchId: 'ctx_1', workspace: '/w/f' };
    },
  };
  return onFeature(
    async (team) => {
      await approvePlan(team.team, '01-api.md');
      inside = () => during(team);
      await body(team, await team.team('dispatch', 'builder', '--ticket', '01'));
    },
    { config, orca },
  );
};

void test('another store connection writes while the worker starts', () => {
  const event = { type: 'gate.opened', data: { gate: gate1, material: 'n.md' } } as const;
  return whileStarting(
    ({ record }) => record(event),
    async ({ record }, { code }) => {
      assert.equal(code, 0);
      assert.deepEqual(
        (await record()).slice(4).map(({ type }) => type),
        ['gate.opened', 'task.dispatched'],
      );
    },
  );
});

void test('a Run closed while the worker starts records nothing and names what was made', () =>
  whileStarting(
    async ({ team }) => {
      await openGate(team, 'gate2');
      await team('gate', 'resolve', 'gate2', '--approve', '--answer', 'ok');
      assert.equal((await team('close')).code, 0);
    },
    async ({ record }, result) => {
      assert.deepEqual(result, {
        code: 1,
        out: '',
        err:
          'team: feature "f" was closed while this command ran: nothing is recorded, but it made Task task_1, worker ctx_1\n' +
          '  fix: orca orchestration worker-stop --dispatch ctx_1\n',
      });
      assert.equal((await record()).at(-1)?.type, 'run.closed');
    },
  ));

void test('a step another call recorded meanwhile is not recorded twice, and what this call made is named', () => {
  const data = { ticket: '01', role: 'builder', round: 1, attempt: 1, orca_task_id: 'task_0', dispatch_id: 'ctx_0', catalog: 'plain', workspace: '/w/f' };
  return whileStarting(
    ({ record }) => record({ type: dispatchType, idemKey: 'task:f:01:builder:1:1', data }),
    async ({ record }, { code, out, err }) => {
      assert.equal(code, 0);
      assert.equal(out, 'already recorded: task.dispatched #5\nnothing to do; end the turn\n');
      assert.match(err, /what this one made is not recorded: task_1, ctx_1, \/w\/f\n {2}fix: stop it in Orca/);
      assert.equal((await record()).length, 5);
    },
  );
});

void test('the spec names the skill of the role, not team-<role>', () =>
  onPlan(async (run) => {
    await sendAndReport(run, 'builder', '01', 'implemented', 'c1');
    await run.dispatch('qc', '01');
    assert.match(specOf(run), /Load the skill `\/skills\/qc\/SKILL\.md` before you start/);
  }));
