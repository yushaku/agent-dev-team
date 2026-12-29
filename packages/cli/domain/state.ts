// What `team` itself knows about a Run, folded from its events. Orca's Tasks are not copied here.
import { field, type TeamEvent } from './events.ts';

export type Stage = 'planning' | 'gate1' | 'building' | 'reviewing' | 'gate2' | 'closed';
type GateStatus = 'open' | 'resolved';
type TicketState = { readonly round: number; readonly verdict?: string };

export type RunState = {
  readonly feature: string;
  readonly runId: string;
  readonly stage: Stage;
  readonly gates: Readonly<Record<string, GateStatus>>;
  readonly tickets: Readonly<Record<string, TicketState>>;
  readonly overrides: readonly string[];
};

const emptyState = (feature: string): RunState => ({
  feature,
  runId: '-',
  stage: 'planning',
  gates: {},
  tickets: {},
  overrides: [],
});

/** Events in `seq` order, already upcast. `runId` is '-' until `run.started`: Orca has no lookup from a worktree to its Run. */
export function fold(feature: string, events: readonly TeamEvent[]): RunState {
  return events.reduce(apply, emptyState(feature));
}

function apply(state: RunState, event: TeamEvent): RunState {
  switch (event.type) {
    case 'run.started': {
      return { ...state, runId: event.runId };
    }
    case 'gate.opened': {
      return { ...state, gates: { ...state.gates, [field(event, 'gate')]: 'open' } };
    }
    case 'gate.resolved': {
      return { ...state, gates: { ...state.gates, [field(event, 'gate')]: 'resolved' } };
    }
    case 'policy.overridden': {
      return { ...state, overrides: [...state.overrides, field(event, 'policy')] };
    }
    case 'run.closed': {
      return { ...state, stage: 'closed' };
    }
    default: {
      return state;
    }
  }
}
