// Reads the telemetry store on every request and answers the panel with chart-ready data. Nothing is cached:
// the panel asks again every few seconds while it is visible, and when this worker says something changed.
import type { OrcaWorkerApi } from 'orca/worker';
import { readSpans, telemetryDbPath } from './telemetry/index.ts';
import { runDetail, runList, type UsageOf } from './runs.ts';
import './protocol.ts';

// Empty until packages/telemetry can read a session's usage from the agent ledger.
const unknownUsage: UsageOf = () => void 0;
let usageOf = unknownUsage;

/** Tests stand in for the ledger. */
export function setUsageSource(source: UsageOf): void {
  usageOf = source;
}

const spans = (filter?: Parameters<typeof readSpans>[1]) => readSpans(telemetryDbPath(process.env), filter);

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('telemetry.runs', () => runList(spans(), usageOf, Date.now()));
  orca.panels.handle('telemetry.run', ({ project, feature, runId }) => runDetail(spans({ project, feature, runId }), usageOf, Date.now()));
  orca.events.on('agent.status.changed', () => {
    orca.panels.post('telemetry.changed', {});
  });
}
