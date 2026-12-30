// The telemetry of TEAM_TELEMETRY=off.
import type { Telemetry } from '../ports/telemetry.ts';

export const noopTelemetry: Telemetry = {
  command: (_name, work) => work(),
  effect: (_name, work) => work(),
  set: () => {
    // Nothing is kept.
  },
  log: () => {
    // Nothing is kept.
  },
  count: () => {
    // Nothing is kept.
  },
  link: () => {
    // Nothing is kept.
  },
  traceId: () => '',
  export: () => {
    // Nothing is kept.
  },
};
