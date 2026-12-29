// Reads the telemetry store and each project's event store on every request and answers the panel with chart-ready
// data. Nothing is cached: the panel asks again every few seconds while visible, and when this worker says so.
import { join } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';
import { configFile } from 'team-cli/adapters/config-file';
import { readSqliteEvents } from 'team-cli/adapters/sqlite-store';
import { readSpans, telemetryDbPath } from 'telemetry';
import { projectsOf, runDetail, runList, type Project, type UsageOf } from './runs.ts';
import './protocol.ts';

// Empty until packages/telemetry can read a session's usage from the agent ledger.
const unknownUsage: UsageOf = () => void 0;
let usageOf = unknownUsage;

/** Tests stand in for the ledger. */
export function setUsageSource(source: UsageOf): void {
  usageOf = source;
}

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
