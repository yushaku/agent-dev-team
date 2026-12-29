// What the panel asks and the worker answers, declared once. Times are milliseconds since the Unix epoch.
export interface Usage {
  tokens: number;
  /** null: the model has no price. Unknown is never zero. */
  costUsd: number | null;
}

/** A sum over sessions: null when nothing in it is known, `unknown` counts the dispatches it leaves out in part or whole. */
export interface UsageTotal {
  tokens: number | null;
  costUsd: number | null;
  unknown: number;
}

export interface Bar {
  startMs: number;
  /** Now, while `running`. */
  endMs: number;
  running: boolean;
}

export interface Dispatch extends Bar {
  kind: 'build' | 'review' | 'fix';
  role: string;
  round: number;
  attempt: number;
  catalog: string | null;
  agent: string | null;
  model: string | null;
  /** null while running, and for an attempt that never reported. */
  verdict: string | null;
  usage: Usage | null;
}

export interface Gate extends Bar {
  /** `gate1` or `gate2`; a gate belongs to the whole Run. */
  gate: string;
}

export interface Totals {
  /** Worker time, summed over dispatches. */
  workerMs: number;
  fixRounds: number;
  attempts: number;
  usage: UsageTotal;
}

export interface Ticket extends Totals {
  ticket: string;
  /** By start. */
  dispatches: Dispatch[];
}

export interface RunKey {
  project: string;
  feature: string;
  runId: string;
}

export interface RunSummary extends RunKey, Bar, Totals {
  tickets: number;
}

export interface RunDetail {
  run: RunSummary;
  tickets: Ticket[];
  gates: Gate[];
}

export interface ProjectTotals extends Totals {
  project: string;
  runs: number;
}

/** A checkout whose config or event store could not be read; its Runs are left out. */
export interface ProjectFailure {
  project: string;
  error: string;
}

declare module 'orca' {
  interface PluginRequests {
    /** Newest Run first, at most 100; project totals cover every Run. */
    'telemetry.runs': { output: { runs: RunSummary[]; projects: ProjectTotals[]; failed: ProjectFailure[] } };
    /** null: the store has no such Run. */
    'telemetry.run': { input: RunKey; output: RunDetail | null };
  }
  interface PluginPanelEvents {
    /** Something may have changed: ask again. */
    'telemetry.changed': Record<string, never>;
  }
}
