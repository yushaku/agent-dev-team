// `team next` against what Orca says: ended workers, waiting questions and prompts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OrcaPrompt, OrcaQuestion, OrcaTask, OrcaWorker } from '../domain/snapshot.ts';
import { onFeature, type Team } from './on-feature.ts';

type Seen = { tasks: OrcaTask[]; workers: OrcaWorker[]; questions: OrcaQuestion[]; prompts: OrcaPrompt[] };

const nothing = 'nothing to do; end the turn\n';
const read = 'orca orchestration worker-read --dispatch ctx_1';
const ended = (status: string): string => `01 builder: worker ended without team submit (${status}); read: ${read}, then: team dispatch builder --ticket 01\n`;
const task = (status: OrcaTask['status']): OrcaTask => ({ id: 'task_1', status, title: '01 builder r1: api' });
const worker = (state: string, ...attention: string[]): OrcaWorker => ({ taskId: 'task_1', dispatchId: 'ctx_1', state, attention });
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
  };
  const catalog = { 'claude-work': { agent: 'claude' } };
  const config = { catalog, tiers: { fast: [], work: ['claude-work'], top: ['claude-work'] } };
  return onFeature(
    async (run) => {
      await run.team('gate', 'open', 'gate1', '--material', 'm.md');
      await run.team('gate', 'resolve', 'gate1', '--approve', '--answer', 'ok', '--ticket', 't/01-api.md');
      assert.equal((await run.team('dispatch', 'builder', '--ticket', '01')).code, 0);
      during = beforeTasks && (() => beforeTasks(run));
      await body({ ...run, seen });
    },
    { config, orca },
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
    assert.equal(await listed(run), 'team dispatch reviewer --ticket 01\n');
  }, report);
});

void test('a pending question names the dispatch and the reply command', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready', 'guidance')];
    run.seen.questions = [{ id: 'msg_1', dispatchId: 'ctx_1' }];
    assert.equal(
      await listed(run),
      '01 builder (ctx_1) asks a question; read: orca orchestration inbox --run run_1 --pending-questions --full, then: orca orchestration reply --id msg_1 --run run_1 --body "<answer>"\n',
    );
  }));

void test('a permission prompt gives the deny command; without its mail, or for another prompt, the PO answers', () =>
  onBuild(async (run) => {
    run.seen.workers = [worker('ready', 'approval')];
    run.seen.prompts = [{ id: 'p1', dispatchId: 'ctx_1', title: 'Allow Bash?' }];
    assert.equal(
      await listed(run),
      `01 builder (ctx_1) waits for permission ("Allow Bash?"); read: ${read}, then: orca orchestration deny --dispatch ctx_1 --prompt p1 --reason "<what to do instead>", or ask the PO to allow it in the worker's chat\n`,
    );
    run.seen.prompts = [];
    assert.equal(await listed(run), `01 builder (ctx_1) waits on permission; read: ${read}, then ask the PO to answer it in the worker's chat\n`);
    run.seen.workers = [worker('ready', 'input')];
    assert.equal(await listed(run), `01 builder (ctx_1) waits on a prompt; read: ${read}, then ask the PO to answer it in the worker's chat\n`);
  }));
