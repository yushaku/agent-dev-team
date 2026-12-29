// `orca plugin check` renders each scenario; `orca plugin shot . --scenario <name>` pictures it.
import { defineCheck } from 'orca/testing';
import { detail, older, projects, run } from './fixtures.ts';

export default defineCheck({
  // The real worker over an empty telemetry store.
  fresh: {},
  recorded: { requests: { 'telemetry.runs': { runs: [run, older], projects, failed: [] }, 'telemetry.run': detail } },
});
