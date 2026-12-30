// One recorded Run, for the panel's tests and `orca plugin shot --scenario`.
import type { Dispatch, ProjectTotals, RunDetail, RunSummary, Ticket } from './protocol.ts';

const at = (minute: number) => Date.UTC(2026, 0, 1, 9) + minute * 60_000;

type Spec = [kind: Dispatch['kind'], round: number, attempt: number, from: number, to: number];

const dispatch = ([kind, round, attempt, from, to]: Spec, running = false): Dispatch => ({
  kind,
  role: kind === 'review' ? 'reviewer' : 'builder',
  round,
  attempt,
  startMs: at(from),
  endMs: at(to),
  running,
  catalog: 'claude-work',
  agent: 'claude',
  model: 'sonnet',
  verdict: running ? null : 'done',
});

const tickets: Ticket[] = [
  {
    ticket: '01',
    workerMs: 33 * 60_000,
    fixRounds: 1,
    attempts: 3,

    dispatches: [dispatch(['build', 1, 1, 4, 22]), dispatch(['review', 1, 1, 23, 30]), dispatch(['fix', 2, 1, 34, 42])],
  },
  {
    ticket: '02',
    workerMs: 56 * 60_000,
    fixRounds: 0,
    attempts: 2,

    // The first attempt never reported and was still running when the second one started.
    dispatches: [dispatch(['build', 1, 1, 6, 48], true), dispatch(['build', 1, 2, 34, 48], true)],
  },
];

export const run: RunSummary = {
  project: '/work/shop',
  feature: 'checkout',
  runId: 'run-2',
  startMs: at(0),
  endMs: at(48),
  running: true,
  tickets: 2,
  workerMs: 89 * 60_000,
  fixRounds: 1,
  attempts: 5,
};

export const older: RunSummary = {
  ...run,
  feature: 'search',
  runId: 'run-1',
  startMs: at(-600),
  endMs: at(-500),
  running: false,
};

export const detail: RunDetail = {
  run,
  tickets,
  gates: [
    { gate: 'gate1', startMs: at(1), endMs: at(4), running: false },
    { gate: 'gate2', startMs: at(44), endMs: at(48), running: true },
  ],
};

export const projects: ProjectTotals[] = [{ project: '/work/shop', runs: 2, workerMs: 189 * 60_000, fixRounds: 3, attempts: 11 }];
