// Reads the telemetry store on every request and answers the panel with chart-ready data. Nothing is cached: the
// panel asks again every few seconds while visible, and when this worker says so.
import type { OrcaWorkerApi } from 'orca/worker';
import { checkRoles, defaultConfig } from 'team-cli/domain/config';
import type { Actor, EventType } from 'team-cli/domain/events';
import { upcast } from 'team-cli/domain/upcast';
import { eventProjects, readEvents, readSpans, telemetryDbPath } from 'telemetry';
import { readHandoffs } from './handoffs.ts';
import { runDetail, runList, type Project } from './runs.ts';
import { readUsage } from './usage.ts';
import './protocol.ts';

/** For a project none of whose records say which roles review. */
const FALLBACK_ROLES = checkRoles(defaultConfig);

function project(path: string): Project {
  const records = readEvents(telemetryDbPath(process.env), { project: path });
  return {
    path,
    // The newest export knows the config best; it speaks for the older events too.
    reviewRoles: records.findLast((record) => record.reviewRoles !== undefined)?.reviewRoles ?? FALLBACK_ROLES,
    events: records.map(({ project: _project, reviewRoles: _roles, type, actor, ...event }) =>
      upcast({ ...event, type: type as EventType, actor: actor as Actor }),
    ),
  };
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('telemetry.usage', readUsage);
  orca.panels.handle('telemetry.handoffs', readHandoffs);
  orca.panels.handle('telemetry.runs', () => runList(eventProjects(telemetryDbPath(process.env)), project, Date.now()));
  // Never filtered by team facts: a span may name its project on the resource, and a linked retry may name no Run.
  orca.panels.handle('telemetry.run', (key) => runDetail(project(key.project), key, readSpans(telemetryDbPath(process.env)), Date.now()));
  orca.events.on('agent.status.changed', () => {
    orca.panels.post('telemetry.changed', {});
  });
}
