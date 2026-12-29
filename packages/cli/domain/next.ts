// The next command for a Run, so the Orchestrator never works out order itself.
import type { RunState, Stage } from './state.ts';

const byStage: Readonly<Record<Stage, string>> = {
  planning: 'team gate open gate1 --material <spec>',
  gate1: 'wait for the PO, then: team gate resolve gate1 --answer "<answer>"',
  building: 'end the turn; the worker wakes you with team submit',
  reviewing: 'end the turn; the reviewer wakes you with team submit',
  gate2: 'wait for the PO, then: team gate resolve gate2 --answer "<answer>"',
  closed: '-',
};

export const nextStep = (state: RunState): string => byStage[state.stage];
