// Reads the telemetry store and each project's event store on every request and answers the panel with chart-ready
// data. Nothing is cached: the panel asks again every few seconds while visible, and when this worker says so.
import { join } from 'node:path';
import type { OrcaWorkerApi } from 'orca/worker';
import { configFile } from 'team-cli/adapters/config-file';
import { readSqliteEvents } from 'team-cli/adapters/sqlite-store';
import { readSpans, telemetryDbPath, type ReadFilter } from 'telemetry';
import { projectsOf, runDetail, runList, type Project, type UsageOf } from './runs.ts';
import './protocol.ts';

// Empty until packages/telemetry can read a session's usage from the agent ledger.
const unknownUsage: UsageOf = () => void 0;
let usageOf = unknownUsage;

/** Tests stand in for the ledger. */
export function setUsageSource(source: UsageOf): void {
  usageOf = source;
}

const spans = (filter?: ReadFilter) => readSpans(telemetryDbPath(process.env), filter);
const project = async (path: string): Promise<Project> => ({
  path,
  config: await configFile.load(path),
  events: readSqliteEvents(join(path, '.team', 'team.db')),
});

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('telemetry.runs', async () => {
    const all = spans();
    const projects = await Promise.all(projectsOf(all).map((path) => project(path)));
    return runList(projects, all, usageOf, Date.now());
  });
  orca.panels.handle('telemetry.run', async (key) => {
    const own = spans({ project: key.project, feature: key.feature, runId: key.runId });
    return runDetail(await project(key.project), key, own, usageOf, Date.now());
  });
  orca.events.on('agent.status.changed', () => {
    orca.panels.post('telemetry.changed', {});
  });
}
