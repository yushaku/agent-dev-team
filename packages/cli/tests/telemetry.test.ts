// What `team` leaves in the telemetry store: one trace per command, logs, metric points, and nothing that changes a command.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readLogs, readMetricPoints, readSpans } from 'telemetry';
import { exec } from '../adapters/exec.ts';
import { sqliteTelemetry } from '../adapters/telemetry-sqlite.ts';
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
      'team.run_id': 'run_1',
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

    const children = readSpans(db, { traceId: dispatch.traceId }).filter(({ parentSpanId }) => parentSpanId === dispatch.spanId);
    for (const name of ['orca createTask', 'orca startWorker', 'git commit', 'store append']) {
      const child = children.find((span) => span.name === name);
      assert.equal(child?.attributes['team.ticket'], ticket, name);
    }
    const [recorded] = await repo.events('task.dispatched');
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
    assert.ok(warnings.some(({ body }) => body === 'override one-task-per-ticket: it is gone'));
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
    const flags = ['--ticket', ticket, '--role', builder, '--round', '1', '--attempt', '1', '--verdict', 'partial', '--report', 'r.md'];
    const submitted = async (name: string, ...variables: string[]) => {
      const env = ['-u', 'CLAUDE_CODE_SESSION_ID', '-u', 'CODEX_THREAD_ID', `TEAM_ORCA_BIN=${orca}`, `AGENT_TELEMETRY_HOME=${join(home, name)}`, ...variables];
      await exec('env', [...env, process.execPath, main, 'submit', '--feature', 'f', ...flags], worktree);
      const [span] = roots(join(home, name, storeFile), submitSpan);
      return [span.attributes['team.agent'], span.attributes['team.session_id']];
    };
    assert.deepEqual(await submitted('none'), [undefined, undefined]);
    assert.deepEqual(await submitted('claude', 'CLAUDE_CODE_SESSION_ID=c1'), ['claude', 'c1']);
    assert.deepEqual(await submitted(codex, 'CODEX_THREAD_ID=x1'), [codex, 'x1']);
  }));
