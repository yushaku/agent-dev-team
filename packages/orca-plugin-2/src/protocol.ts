// What the panel asks and the worker answers, declared once. Times are milliseconds since the Unix epoch.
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
  objective: string | null;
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

/** A checkout whose config or events could not be read; its Runs are left out. */
export interface ProjectFailure {
  project: string;
  error: string;
}

export interface UsageRange {
  start: string;
  end: string;
}

interface UsageTask {
  id: string;
  title: string;
  tokens: number;
  sessions: number;
}

export interface UsageProject {
  name: string;
  tokens: number;
  tasks: UsageTask[];
}

export interface UsageSnapshot {
  available: boolean;
  projects: UsageProject[];
}

interface HandoffEvent {
  at: number;
  kind: string;
  role: string | null;
  toRole: string | null;
  from: string;
  to: string;
  text: string;
  excerpt: string;
}

interface HandoffBlock {
  title: string;
  role: string;
  start: number;
  end: number | null;
  kind: 'worker' | 'gate';
}

export interface HandoffFlow {
  title: string;
  start: number;
  blocks: HandoffBlock[];
  events: HandoffEvent[];
}

declare module 'orca' {
  interface PluginRequests {
    'telemetry.usage': { input: UsageRange; output: UsageSnapshot };
    'telemetry.handoffs': { input: { runId: string }; output: HandoffFlow | null };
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
