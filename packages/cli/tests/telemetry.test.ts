// What `team` leaves in the telemetry store: one trace per command, logs, metric points, and nothing that changes a command.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readLogs, readMetricPoints, readSpans } from 'telemetry';
import { exec } from '../adapters/exec.ts';
import { sqliteTelemetry } from '../adapters/telemetry-sqlite.ts';
import type { ProjectConfig } from '../domain/config.ts';
import { onFeature, type Team } from './on-feature.ts';
import { commit, onRepo, type Repo } from './on-repo.ts';

async function inTemp(work: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'team-telemetry-'));
  try {
    await work(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
}

const builder = 'builder';
const codex = 'codex';
const ticket = '01';
const oneTask = 'one-task-per-ticket';
const down = 'orca is down';
const runId = 'run_1';
const dispatched = 'task.dispatched';
const submitSpan = 'team submit';
const dispatchSpan = 'team dispatch';
const storeFile = 'telemetry.db';
const main = join(import.meta.dirname, '..', 'main.ts');

/** A Run on a real repository whose telemetry goes to a store of its own. */
const traced = (work: (repo: Repo, db: string, home: string) => Promise<void>): Promise<void> =>
  inTemp((home) => {
    const db = join(home, storeFile);
    const options = { telemetry: sqliteTelemetry(db, { 'service.name': 'team-cli' }), sessions: { claude: 'session-c', codex: 'session-x' } };
    return onRepo([ticket], (repo) => work(repo, db, home), {}, options);
  });

const roots = (db: string, name: string) => readSpans(db).filter((span) => span.name === name && span.parentSpanId === undefined);

const points = (db: string, name: string) => readMetricPoints(db).filter((point) => point.name === name);

void test('a dispatch and a submit are linked traces with the team facts, effect spans and counters', () =>
  traced(async (repo, db) => {
    await repo.send(builder, ticket);
    await commit(repo.worktree(ticket), 'a.txt');
    await repo.submit(builder, ticket, 'implemented');

    const [dispatch] = roots(db, dispatchSpan);
    const [submit] = roots(db, submitSpan);
    assert.deepEqual(submit.links, [{ traceId: dispatch.traceId, spanId: dispatch.spanId }]);
    assert.equal(dispatch.status.code, 'ok');
    assert.deepEqual(dispatch.attributes, {
      'team.project': repo.dir,
      'team.feature': 'f',
      'team.run_id': runId,
      'team.ticket': ticket,
      'team.role': builder,
      'team.round': 1,
      'team.attempt': 1,
      'team.catalog': 'work',
      'team.agent': 'claude',
      'team.task_id': 'task_1',
      'team.dispatch_id': 'ctx_of_task_1',
    });
    // Git names the main checkout by its real path from a linked worktree.
    const project = await realpath(repo.dir);
    assert.deepEqual(submit.attributes, { ...dispatch.attributes, 'team.project': project, 'team.verdict': 'implemented', 'team.session_id': 'session-c' });
    // A consumer finds the projects from the resources.
    assert.deepEqual(
      [dispatch.resource, submit.resource],
      [
        { 'service.name': 'team-cli', 'team.project': repo.dir },
        { 'service.name': 'team-cli', 'team.project': project },
      ],
    );

    const children = readSpans(db, { traceId: dispatch.traceId }).filter(({ parentSpanId }) => parentSpanId === dispatch.spanId);
    for (const name of ['orca createTask', 'orca startWorker', 'git commit', 'store append']) {
      const child = children.find((span) => span.name === name);
      assert.equal(child?.attributes['team.ticket'], ticket, name);
    }
    const [recorded] = await repo.events(dispatched);
    assert.equal(recorded.traceId, dispatch.traceId);

    assert.deepEqual(
      points(db, 'team.dispatches').map(({ attributes }) => attributes['team.ticket']),
      [ticket],
    );
    assert.deepEqual(
      points(db, 'team.reports').map(({ attributes }) => attributes['team.verdict']),
      ['implemented'],
    );
    assert.ok(points(db, 'team.command.duration_ms').some(({ attributes }) => attributes['team.command'] === 'submit'));
    assert.deepEqual([...points(db, 'team.attempts'), ...points(db, 'team.fix_rounds')], []);
  }));

void test('a retry counts an attempt, and the builder of a later round a fix round', () =>
  traced(async (repo, db) => {
    await repo.send(builder, ticket);
    await repo.submit(builder, ticket, 'partial');
    await repo.send(builder, ticket);
    await commit(repo.worktree(ticket), 'a.txt');
    await repo.submit(builder, ticket, 'implemented');
    await repo.send('reviewer', ticket);
    await repo.submit('reviewer', ticket, 'changes requested');
    await repo.send(builder, ticket);
    assert.deepEqual([points(db, 'team.dispatches').length, points(db, 'team.attempts').length, points(db, 'team.fix_rounds').length], [4, 1, 1]);
  }));

void test('a refusal, a warning and an override are logs with their policy id and fix', () =>
  traced(async (repo, db) => {
    await repo.send(builder, ticket);
    assert.equal((await repo.team('dispatch', builder, '--ticket', ticket)).code, 1);

    const [refusal] = readLogs(db).filter(({ severity }) => severity === 'error');
    assert.match(refusal.body, /a worker still has/);
    assert.deepEqual(refusal.attributes['team.policy_ids'], [oneTask]);
    assert.match(String(refusal.attributes['team.fix']), /--override one-task-per-ticket/);
    assert.equal(refusal.attributes['team.ticket'], ticket);
    const failed = roots(db, dispatchSpan).at(-1);
    assert.equal(failed?.status.code, 'error');
    assert.equal(failed.traceId, refusal.traceId);
    assert.match(String(failed.attributes['team.refusal']), /a worker still has/);
    assert.equal(points(db, 'team.refusals').length, 1);

    const overridden = await repo.team('dispatch', 'reviewer', '--ticket', ticket, '--override', oneTask, '--because', 'it is gone');
    assert.equal(overridden.code, 0, overridden.err);
    const warnings = readLogs(db).filter(({ severity }) => severity === 'warn');
    const override = warnings.find(({ body }) => body === 'override one-task-per-ticket: it is gone');
    assert.match(String(override?.attributes['team.fix']), /stop it in Orca/);
    assert.ok(warnings.some(({ attributes }) => String(attributes['team.policy_ids']) === 'review-without-build' && attributes['team.fix']));
    const last = roots(db, dispatchSpan).at(-1);
    assert.deepEqual(last?.attributes['team.policy_ids'], [oneTask, 'review-without-build']);
    assert.equal(points(db, 'team.overrides').length, 1);
  }));

void test('a failing Orca call is an error on its span, on the command and in the logs', () =>
  inTemp((home) => {
    const db = join(home, storeFile);
    return onFeature(
      async ({ team }) => {
        assert.equal((await team('status')).code, 1);
        const [root] = roots(db, 'team status');
        const child = readSpans(db, { traceId: root.traceId }).find(({ name }) => name === 'orca tasks');
        assert.deepEqual(
          [root.status, child?.status],
          [
            { code: 'error', message: down },
            { code: 'error', message: down },
          ],
        );
        assert.ok(readLogs(db).some(({ severity, body }) => severity === 'error' && body === down));
        assert.equal((await team('retro', 'list')).code, 0);
        const ofRun = readSpans(db, { runId }).map(({ name }) => name);
        assert.deepEqual(
          ['team status', 'team retro list'].filter((name) => !ofRun.includes(name)),
          [],
        );
      },
      { orca: { tasks: () => Promise.reject(new Error(down)) }, telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('a telemetry store that cannot be written changes neither output nor exit code', () =>
  inTemp(async (home) => {
    await writeFile(join(home, 'file'), '');
    const run = async (telemetry?: ReturnType<typeof sqliteTelemetry>) => {
      const results: unknown[] = [];
      const work = async ({ team }: Team) => {
        results.push(await team('gate', 'open', 'gate1', '--material', 'm.md'), await team('gate', 'open', 'gate9', '--material', 'm.md'));
      };
      await onFeature(work, { ...(telemetry && { telemetry }) });
      return results;
    };
    assert.deepEqual(await run(sqliteTelemetry(join(home, 'file', storeFile), {})), await run());
  }));

void test('the CLI writes to AGENT_TELEMETRY_HOME, and nothing with TEAM_TELEMETRY=off', () =>
  inTemp(async (home) => {
    const inbox = (name: string, ...env: string[]) =>
      exec('env', [`AGENT_TEAM_HOME=${home}`, `AGENT_TELEMETRY_HOME=${join(home, name)}`, ...env, process.execPath, main, 'inbox'], home);
    await inbox('off', 'TEAM_TELEMETRY=off');
    await inbox('on');
    assert.equal(existsSync(join(home, 'off')), false);
    assert.equal(roots(join(home, 'on', storeFile), 'team inbox').length, 1);
  }));

void test('a submit records the session of CLAUDE_CODE_SESSION_ID or CODEX_THREAD_ID, and none without them', () =>
  traced(async (repo, _db, home) => {
    await repo.send(builder, ticket);
    const worktree = repo.worktree(ticket);
    await writeFile(join(worktree, 'r.md'), 'report');
    const orca = join(home, 'orca');
    await writeFile(orca, '#!/bin/sh\necho \'{"ok":true,"result":{"tasks":[],"workers":[],"messages":[]}}\'\n');
    await chmod(orca, 0o755);
    const flags = ['--role', builder, '--round', '1', '--attempt', '1', '--verdict', 'partial', '--report', 'r.md'];
    const submitted = (name: string, no: string, ...variables: string[]) => {
      const env = ['-u', 'CLAUDE_CODE_SESSION_ID', '-u', 'CODEX_THREAD_ID', `TEAM_ORCA_BIN=${orca}`, `AGENT_TELEMETRY_HOME=${join(home, name)}`, ...variables];
      // Refused when the Run has no Task for the ticket: the exit code is not what is asked here.
      spawnSync('env', [...env, process.execPath, main, 'submit', '--feature', 'f', '--ticket', no, ...flags], { cwd: worktree });
      const [span] = roots(join(home, name, storeFile), submitSpan);
      return [span.attributes['team.agent'], span.attributes['team.session_id']];
    };
    assert.deepEqual(submitted('none', ticket), ['claude', undefined]);
    assert.deepEqual(submitted('claude', ticket, 'CLAUDE_CODE_SESSION_ID=c1'), ['claude', 'c1']);
    // Another agent's variable, inherited: not this worker's session.
    assert.deepEqual(submitted('inherited', ticket, 'CODEX_THREAD_ID=x1'), ['claude', undefined]);
    assert.deepEqual(submitted(codex, '09', 'CODEX_THREAD_ID=x1'), [codex, 'x1']);
  }));

void test('a command line the parser rejects is one failed command, with the same stderr and exit code', () =>
  inTemp((home) => {
    // The parser's work before it rejects: the diagnostic takes 120 ms to write.
    const slow =
      'data:text/javascript,const write=process.stderr.write.bind(process.stderr);' +
      'process.stderr.write=(...args)=>{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,120);return write(...args)}';
    const run = (name: string, ...env: string[]) =>
      spawnSync('env', [`AGENT_TELEMETRY_HOME=${join(home, name)}`, ...env, process.execPath, '--import', slow, main, 'submit', '--ticket', '02'], {
        cwd: home,
        encoding: 'utf8',
      });
    const off = run('off', 'TEAM_TELEMETRY=off');
    const on = run('on');
    assert.match(on.stderr, /--role/);
    assert.deepEqual([on.status, on.stderr], [252, off.stderr]);
    const db = join(home, 'on', storeFile);
    const spans = readSpans(db);
    assert.deepEqual(
      spans.map(({ name, status }) => [name, status.code]),
      [[submitSpan, 'error']],
    );
    assert.equal(readLogs(db).length, 1);
    assert.match(readLogs(db)[0].body, /--role/);
    const [{ startNs, endNs }] = spans;
    const [{ timeNs }] = readLogs(db);
    assert.ok(startNs <= timeNs && timeNs <= endNs);
    assert.ok(endNs - startNs >= 120_000_000n, `span of ${String(endNs - startNs)} ns`);
    const [duration, ...others] = points(db, 'team.command.duration_ms');
    assert.deepEqual(others, []);
    assert.ok(
      'value' in duration && duration.value >= 120,
      JSON.stringify(duration, (_, v: unknown) => (typeof v === 'bigint' ? String(v) : v)),
    );
    return Promise.resolve();
  }));

void test('a refused submit of a known Task is linked to its dispatch and names the session', () =>
  traced(async (repo, db) => {
    await repo.send(builder, ticket);
    const worktree = repo.worktree(ticket);
    await writeFile(join(worktree, 'r.md'), 'report');
    const flags = ['--ticket', ticket, '--role', builder, '--round', '1', '--attempt', '1'];
    const refusals = [
      ['--verdict', 'partial', '--report', 'missing.md'],
      ['--verdict', 'nonsense', '--report', 'r.md'],
      ['--verdict', 'partial', '--report', 'r.md', '--commit', 'nowhere'],
    ];
    // One after another: a command's exit code is the process's.
    const refused = await refusals.reduce<Promise<number[]>>(
      async (done, rest) => [...(await done), (await repo.teamIn(worktree, 'submit', ...flags, ...rest)).code],
      Promise.resolve([]),
    );
    assert.deepEqual(refused, [1, 1, 1]);
    const [dispatch] = roots(db, dispatchSpan);
    assert.deepEqual(
      roots(db, submitSpan).map(({ links, attributes }) => [
        links[0]?.traceId,
        attributes['team.agent'],
        attributes['team.session_id'],
        attributes['team.run_id'],
      ]),
      refusals.map(() => [dispatch.traceId, 'claude', 'session-c', runId]),
    );
  }));

/** A submit after `between`, on a Run whose catalog can change under it. */
const submitAfter = (sessions: Record<string, string>, between: (repo: Repo, catalog: ProjectConfig['catalog']) => Promise<void>) => {
  const catalog: ProjectConfig['catalog'] = { work: { agent: 'claude', model: 'sonnet' } };
  let facts: unknown;
  return inTemp((home) => {
    const db = join(home, storeFile);
    return onRepo(
      [ticket],
      async (repo) => {
        await between(repo, catalog);
        await repo.submit(builder, ticket, 'partial');
        const [span] = roots(db, submitSpan);
        facts = [span.attributes['team.agent'], span.attributes['team.model'], span.attributes['team.session_id']];
      },
      { catalog },
      { telemetry: sqliteTelemetry(db, {}), sessions },
    );
  }).then(() => facts);
};

void test('a submit is attributed to what its Task was launched with, though the alias changed since', async () => {
  const facts = await submitAfter({ claude: 'session-c', codex: 'session-x' }, async (repo, catalog) => {
    await repo.send(builder, ticket);
    Object.assign(catalog, { work: { agent: 'codex', model: 'gpt' } });
  });
  assert.deepEqual(facts, ['claude', 'sonnet', 'session-c']);
});

void test('a dispatch an older team recorded takes the agent from the session and guesses no model', async () => {
  const facts = await submitAfter({ codex: 'session-x' }, async (repo) => {
    await repo.send(builder, ticket);
    const [sent] = await repo.events(dispatched);
    const { agent: _agent, model: _model, ...data } = sent.data;
    await repo.record({ type: dispatched, data: { ...data, orca_task_id: 'task_old', attempt: 2 } });
  });
  assert.deepEqual(facts, [codex, undefined, 'session-x']);
});

void test('a command ended by one failing call still records the calls that were running beside it', () =>
  inTemp((home) => {
    const db = join(home, storeFile);
    const slow = new Promise<never[]>((done) => setTimeout(done, 20, []));
    return onFeature(
      async ({ team }) => {
        const result = await team('status');
        assert.deepEqual([result.code, result.err], [1, `team: ${down}\n`]);
        assert.ok(readSpans(db).some(({ name }) => name === 'orca workers'));
      },
      { orca: { tasks: () => Promise.reject(new Error(down)), workers: () => slow }, telemetry: sqliteTelemetry(db, {}) },
    );
  }));
