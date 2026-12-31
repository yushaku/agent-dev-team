// `team next` against what Orca says: ended workers, waiting questions and prompts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OrcaPrompt, OrcaQuestion, OrcaTask, OrcaWorker } from '../domain/snapshot.ts';
import { onFeature, type Team } from './on-feature.ts';

type Seen = { tasks: OrcaTask[]; workers: OrcaWorker[]; questions: OrcaQuestion[]; prompts: OrcaPrompt[] };

const nothing = 'nothing to do; end the turn\n';
const read = 'orca orchestration worker-read --dispatch ctx_1';
const ended = (status: string): string =>
  `01 builder: worker ended without team submit (${status}); read: ${read}, then: team dispatch builder --ticket 01 --feature f\n`;
// One agent slot, so a second Task out fills it.
const maxAgents = 1;
const task = (status: OrcaTask['status']): OrcaTask => ({ id: 'task_1', status, title: '01 builder r1: api' });
const worker = (state: string, ...attention: string[]): OrcaWorker => ({ taskId: 'task_1', dispatchId: 'ctx_1', state, attention });
const prompt = (id: string, approvable = false): OrcaPrompt => ({ id, dispatchId: 'ctx_1', title: 'Allow Bash?', approvable });
const listed = async ({ team }: Team): Promise<string> => (await team('next')).out;

/** Ticket 01 with a builder out; `seen` is what Orca answers from then on. */
function onBuild(body: (run: Team & { readonly seen: Seen }) => Promise<void>, beforeTasks?: (run: Team) => Promise<unknown>): Promise<void> {
  const seen: Seen = { tasks: [], workers: [], questions: [], prompts: [] };
  let made = 0;
  let during: (() => Promise<unknown>) | undefined;
  const orca = {
    tasks: async () => {
      await during?.();
      return seen.tasks;
    },
    workers: () => Promise.resolve(seen.workers),
    questions: () => Promise.resolve(seen.questions),
    prompts: () => Promise.resolve(seen.prompts),
    createTask: () => Promise.resolve(`task_${String(++made)}`),
    startWorker: (_run: string, taskId: string) => Promise.resolve({ dispatchId: taskId.replace('task', 'ctx'), workspace: '/w/f' }),
    followUp: () => {
      const taskId = `task_${String(++made)}`;
      return Promise.resolve({ taskId, dispatchId: taskId.replace('task', 'ctx') });
    },
  };
  const catalog = { 'claude-work': { agent: 'claude' } };
  const config = { maxAgents, catalog, tiers: { fast: [], work: ['claude-work'], top: ['claude-work'] } };
  const git = { commit: () => Promise.resolve('c0') };
  return onFeature(
    async (run) => {
      await run.team('gate', 'open', 'gate1', '--material', 'm.md');
      await run.team('gate', 'resolve', 'gate1', '--approve', '--answer', 'ok', '--ticket', 't/01-api.md');
      assert.equal((await run.team('dispatch', 'builder', '--ticket', '01')).code, 0);
      during = beforeTasks && (() => beforeTasks(run));
      await body({ ...run, seen });
    },
    { config, orca, git },
  );
}

void test('a failed Task without a report is listed, and can be dispatched again as attempt 2', () =>
  onBuild(async (run) => {
    run.seen.tasks = [task('failed')];
    run.seen.workers = [worker('failed', 'failure')];
    assert.equal(await listed(run), ended('failed'));
    const again = await run.team('dispatch', 'builder', '--ticket', '01');
    assert.deepEqual({ code: again.code, err: again.err }, { code: 0, err: '' });
    assert.match(again.out, /nothing to do; end the turn\n$/);
    assert.equal((await run.record()).at(-1)?.data.attempt, 2);
  }));

void test('a completed or blocked Task without a report is listed', () =>
  onBuild(async (run) => {
    run.seen.tasks = [task('completed')];
    assert.equal(await listed(run), ended('completed'));
    run.seen.tasks = [task('blocked')];
    assert.equal(await listed(run), ended('blocked'));
  }));

void test('a worker that died and left its Task ready is listed; a live one is not', () =>
  onBuild(async (run) => {
    run.seen.tasks = [task('ready')];
    run.seen.workers = [worker('stopped')];
    assert.equal(await listed(run), ended('stopped'));
    // Started again by hand on the same Task.
    run.seen.workers = [{ ...worker('ready'), dispatchId: 'ctx_2' }, worker('stopped')];
    assert.equal(await listed(run), nothing);
  }));

void test('a reported Task is listed once, for its review, also when it reports while Orca is read', () => {
  const report = (run: Team) =>
    run.record({ type: 'report.submitted', idemKey: 'report:task_1', data: { orca_task_id: 'task_1', verdict: 'implemented', report_path: 'r.md' } });
  return onBuild(async (run) => {
    run.seen.tasks = [task('completed')];
    run.seen.workers = [worker('succeeded')];
    assert.equal(await listed(run), 'team dispatch reviewer --ticket 01 --feature f\n');
  }, report);
});

void test('a pending question names the dispatch and the reply command', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready', 'guidance')];
    run.seen.questions = [{ id: 'msg_1', dispatchId: 'ctx_1' }];
    assert.equal(
      await listed(run),
      '01 builder (ctx_1) asks a question; read: orca orchestration inbox --terminal run:run_1 --pending-questions --full, then: orca orchestration reply --id msg_1 --run run_1 --body "<answer>"\n',
    );
  }));

void test('a permission prompt gives the deny command; without its mail, or for another prompt, the PO answers', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready', 'approval')];
    run.seen.prompts = [prompt('p1')];
    assert.equal(
      await listed(run),
      `01 builder (ctx_1) waits for permission ("Allow Bash?"); read: ${read}, then: orca orchestration deny --dispatch ctx_1 --prompt p1 --reason "<what to do instead>", or ask the PO to allow it in the worker's chat\n`,
    );
    run.seen.prompts = [];
    assert.equal(await listed(run), `01 builder (ctx_1) waits on permission; read: ${read}, then ask the PO to answer it in the worker's chat\n`);
    run.seen.workers = [worker('ready', 'input')];
    assert.equal(await listed(run), `01 builder (ctx_1) waits on a prompt; read: ${read}, then ask the PO to answer it in the worker's chat\n`);
  }));

void test('an open prompt is listed when worker-list shows no attention, and not once its worker ended', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready')];
    run.seen.prompts = [prompt('p1')];
    assert.match(await listed(run), /^01 builder \(ctx_1\) waits for permission \("Allow Bash\?"\); .*deny --dispatch ctx_1 --prompt p1 /);
    run.seen.workers = [worker('stopped')];
    assert.doesNotMatch(await listed(run), /permission/);
  }));

void test('every open prompt is listed, and approve is offered only when Orca offers it', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready', 'approval')];
    run.seen.prompts = [prompt('p2', true), prompt('p1')];
    const [newer, older] = (await listed(run)).split('\n');
    const approve = 'orca orchestration approve --dispatch ctx_1 --prompt p2 --reason "<why it is safe>"';
    const deny = 'orca orchestration deny --dispatch ctx_1 --prompt p2 --reason "<what to do instead>"';
    assert.equal(newer, `01 builder (ctx_1) waits for permission ("Allow Bash?"); read: ${read}, then: ${approve}, or ${deny}`);
    assert.match(older, /deny --dispatch ctx_1 --prompt p1 /);
    assert.doesNotMatch(older, /approve/);
  }));

void test('an ended ticket is offered for dispatch only once an agent slot is free', () =>
  onBuild(async (run) => {
    run.seen.tasks = [task('failed')];
    await run.record({
      type: 'task.dispatched',
      data: { ticket: '02', role: 'builder', round: 1, attempt: 1, orca_task_id: 'task_2', dispatch_id: 'ctx_2', catalog: 'c', workspace: '/w/f-02' },
    });
    run.seen.tasks = [task('failed'), { id: 'task_2', status: 'dispatched', title: '02' }];
    assert.equal(await listed(run), `01 builder: worker ended without team submit (failed); read: ${read}, no agent slot is left, start it again later\n`);
    await run.record({ type: 'report.submitted', idemKey: 'report:task_2', data: { orca_task_id: 'task_2', verdict: 'partial', report_path: 'r.md' } });
    assert.match(await listed(run), /, then: team dispatch builder --ticket 01 --feature f\n/);
  }));
