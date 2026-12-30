// Reads the telemetry store on every request and answers the panel with chart-ready data. Nothing is cached: the
// panel asks again every few seconds while visible, and when this worker says so.
import type { OrcaWorkerApi } from 'orca/worker';
import { configFile } from 'team-cli/adapters/config-file';
import type { Actor, EventType } from 'team-cli/domain/events';
import { upcast } from 'team-cli/domain/upcast';
import { readEvents, readSpans, telemetryDbPath } from 'telemetry';
import { runDetail, runList, type Project } from './runs.ts';
import './protocol.ts';

type Exported = ReturnType<typeof readEvents>;

// Never filtered by team facts: a span may name its project on the resource, and a linked retry may name no Run.
const spans = () => readSpans(telemetryDbPath(process.env));
const project = async (path: string, events: Exported): Promise<Project> => ({
  path,
  config: await configFile.load(path),
  events: events.map(({ project: _project, type, actor, ...event }) => upcast({ ...event, type: type as EventType, actor: actor as Actor })),
});

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('telemetry.runs', async () => {
    const byProject = [...Map.groupBy(readEvents(telemetryDbPath(process.env)), (event) => event.project)];
    // One checkout that cannot be read leaves the others' Runs on screen.
    const read = await Promise.allSettled(byProject.map(([path, events]) => project(path, events)));
    const projects = read.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const failed = read.flatMap((result, index) => (result.status === 'rejected' ? [{ project: byProject[index][0], error: String(result.reason) }] : []));
    return { ...runList(projects, spans(), Date.now()), failed };
  });
  orca.panels.handle('telemetry.run', async (key) => {
    const events = readEvents(telemetryDbPath(process.env), { project: key.project });
    return runDetail(await project(key.project, events), key, spans(), Date.now());
  });
  orca.events.on('agent.status.changed', () => {
    orca.panels.post('telemetry.changed', {});
  });
}
