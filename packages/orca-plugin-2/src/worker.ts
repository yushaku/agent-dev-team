// Reads the telemetry store and each project's event store on every request and answers the panel with chart-ready
// data. Nothing is cached: the panel asks again every few seconds while visible, and when this worker says so.
import { join } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';
import { configFile } from 'team-cli/adapters/config-file';
import { readSqliteEvents } from 'team-cli/adapters/sqlite-store';
import { ledgerHomePath, readSpans, sessionUsage, telemetryDbPath } from 'telemetry';
import { projectsOf, runDetail, runList, type Project, type UsageOf } from './runs.ts';
import './protocol.ts';

const ns = (ms: number): bigint => BigInt(ms) * 1_000_000n;

/** A ledger that cannot be read leaves usage unknown: the Run's own facts stay on screen. */
const usageOf: UsageOf = ({ agent, sessionId, fromMs, toMs }) => {
  try {
    const window = { ...(fromMs !== undefined && { fromNs: ns(fromMs) }), ...(toMs !== undefined && { toNs: ns(toMs) }) };
    const usage = sessionUsage(ledgerHomePath(process.env), { agent, sessionId, ...window });
    if (!usage) {
      return void 0;
    }
    const { fresh, cacheRead, cacheWrite, output } = usage.tokens;
    return { tokens: fresh + cacheRead + cacheWrite + output, costUsd: usage.costUsd ?? null };
  } catch {
    return void 0;
  }
};

// Never filtered by team facts: a span may name its project on the resource, and a linked retry may name no Run.
const spans = () => readSpans(telemetryDbPath(process.env));
const project = async (path: string): Promise<Project> => ({
  path,
  config: await configFile.load(path),
  events: readSqliteEvents(join(path, '.team', 'team.db')),
});

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('telemetry.runs', async () => {
    const all = spans();
    const paths = projectsOf(all);
    // One checkout that cannot be read leaves the others' Runs on screen.
    const read = await Promise.allSettled(paths.map((path) => project(path)));
    const projects = read.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const failed = read.flatMap((result, index) => (result.status === 'rejected' ? [{ project: paths[index], error: String(result.reason) }] : []));
    return { ...runList(projects, all, usageOf, Date.now()), failed };
  });
  orca.panels.handle('telemetry.run', async (key) => {
    return runDetail(await project(key.project), key, spans(), usageOf, Date.now());
  });
  orca.events.on('agent.status.changed', () => {
    orca.panels.post('telemetry.changed', {});
  });
}
