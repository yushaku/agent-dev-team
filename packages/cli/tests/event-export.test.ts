// Every event `team` records reaches the telemetry store as a log record, once, however often the export runs.
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readEvents, readLogs } from 'telemetry';
import { sqliteTelemetry } from '../adapters/telemetry-sqlite.ts';
import { defaultConfig } from '../domain/config.ts';
import { onFeature, type Team } from './on-feature.ts';

async function inTemp(work: (dir: string) => Promise<void>): Promise<void> {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'team-export-')));
  try {
    await work(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
}

const storeFile = 'telemetry.db';
const closed = 'run.closed';
const gate = (team: Team['team']) => team('gate', 'open', 'gate1', '--material', 'm.md');
const seqs = (db: string, project: string) => readEvents(db, { project }).map(({ seq }) => seq);

void test('a command exports the events it recorded, in the shape domain reads', () =>
  inTemp(async (home) => {
    const db = join(home, storeFile);
    await onFeature(
      async ({ dir, team, record }) => {
        await gate(team);
        const stored = await record();
        assert.deepEqual(
          readEvents(db, { project: dir, feature: 'f' }),
          stored.map(({ seq, feature, runId, type, v, actor, data, at, traceId }) => ({
            project: dir,
            seq,
            feature,
            runId,
            type,
            v,
            actor,
            data,
            at,
            ...(traceId !== undefined && { traceId }),
            reviewRoles: ['reviewer'],
          })),
        );
        const last = readLogs(db).findLast(({ attributes }) => 'team.event.seq' in attributes);
        assert.equal(last?.body, 'gate.opened');
        assert.equal(last.resource['team.project'], dir);
        assert.equal(last.timeNs, BigInt(Date.parse(stored[1].at)) * 1_000_000n);
        assert.deepEqual(readEvents(db, { project: dir, feature: 'other' }), []);
      },
      { telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('a failed export changes nothing, the next command catches up, and nothing is exported twice', () =>
  inTemp(async (home) => {
    // A file where the store's folder should be.
    const blocked = join(home, 'store');
    const db = join(blocked, storeFile);
    await writeFile(blocked, '');
    await onFeature(
      async ({ dir, team, record }) => {
        assert.equal((await gate(team)).code, 0);
        const traces = (await record()).map(({ traceId }) => traceId);
        assert.ok(traces.every(Boolean));
        await rm(blocked);
        assert.equal((await team('status')).code, 0);
        assert.deepEqual(seqs(db, dir), [1, 2]);
        assert.deepEqual(
          readEvents(db).map(({ traceId }) => traceId),
          traces,
        );
        await team('status');
        await team('log');
        assert.deepEqual(seqs(db, dir), [1, 2]);
      },
      { telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('a command refused before it opens the store still catches up, and stays refused', () =>
  inTemp(async (home) => {
    const blocked = join(home, 'store');
    const db = join(blocked, storeFile);
    await writeFile(blocked, '');
    await onFeature(
      async ({ dir, team }) => {
        const refused = await team('next', '--all', '--feature', 'f');
        await rm(blocked);
        assert.deepEqual(await team('next', '--all', '--feature', 'f'), refused);
        assert.equal(refused.code, 1);
        assert.deepEqual(seqs(db, dir), [1]);
      },
      { telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('each record says which roles review by the project config', () =>
  inTemp(async (home) => {
    const db = join(home, storeFile);
    const roles = { ...defaultConfig.roles, qc: { tier: 'fast' as const, skill: 'qc', reviews: 'builder' } };
    await onFeature(
      async ({ dir, team }) => {
        await gate(team);
        assert.deepEqual(
          readEvents(db, { project: dir }).map(({ reviewRoles }) => reviewRoles),
          [
            ['reviewer', 'qc'],
            ['reviewer', 'qc'],
          ],
        );
      },
      { config: { roles }, telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('events caught up after a closed Run carry the config roles, whichever command sends them', () =>
  inTemp(async (home) => {
    const blocked = join(home, 'store');
    const db = join(blocked, storeFile);
    await writeFile(blocked, '');
    const roles = { ...defaultConfig.roles, qc: { tier: 'fast' as const, skill: 'qc', reviews: 'builder' } };
    await onFeature(
      async ({ dir, team, record }) => {
        await gate(team);
        await record({ type: closed, data: {} });
        await rm(blocked);
        // Loads the config only after it lets go of the store.
        assert.equal((await team('retro', 'list', '--all')).code, 0);
        const exported = readEvents(db, { project: dir });
        assert.equal(exported.at(-1)?.type, closed);
        assert.ok(exported.every(({ reviewRoles }) => reviewRoles?.includes('qc')));
      },
      { config: { roles }, telemetry: sqliteTelemetry(db, {}) },
    );
  }));

void test('a config that cannot be read still lets the events out, without roles', () =>
  inTemp(async (home) => {
    const db = join(home, storeFile);
    let broken = false;
    await onFeature(
      async ({ dir, team, record }) => {
        broken = true;
        await record({ type: closed, data: {} });
        await team('log');
        const last = readEvents(db, { project: dir }).at(-1);
        assert.equal(last?.type, closed);
        assert.equal(last.reviewRoles, undefined);
      },
      {
        telemetry: sqliteTelemetry(db, {}),
        loadConfig: () => {
          if (broken) {
            throw new Error('broken');
          }
          return defaultConfig;
        },
      },
    );
  }));

void test('two projects keep their own seqs', () =>
  inTemp(async (home) => {
    const db = join(home, storeFile);
    const options = { telemetry: sqliteTelemetry(db, {}) };
    await onFeature(async (one) => {
      await gate(one.team);
      await onFeature((two) => {
        assert.deepEqual([seqs(db, one.dir), seqs(db, two.dir)], [[1, 2], [1]]);
        return Promise.resolve();
      }, options);
    }, options);
  }));
