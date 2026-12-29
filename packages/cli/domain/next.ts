// The next command for a Run, so the Orchestrator never works out order itself.
import { builder, type RunState } from './state.ts';

const endTurn = 'end the turn; the worker wakes you with team submit';
/** The PO's yes, then the PO's no. Approving gate1 lists the tickets of the plan. */
export const resolveGate = (gate: string): string =>
  `team gate resolve ${gate} --approve --answer "<answer>"${gate === 'gate1' ? ' --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket)' : ''}, or --reject --answer "<answer>"`;
const askPo = (gate: string): string => `wait for the PO, then: ${resolveGate(gate)}`;
const openGate1 = 'team gate open gate1 --material <spec>';
/** Every command but this one needs the feature's Run. */
export const startRun = (feature: string): string => `team init ${feature} --objective "<text>"`;
const dispatch = (role: string, ticket: string): string => `team dispatch ${role} --ticket ${ticket}`;

export function nextStep(state: RunState): string {
  if (state.runId === '-') {
    return startRun(state.feature);
  }
  switch (state.stage) {
    case 'planning': {
      return state.gates.gate1 === 'rejected' ? `revise the spec for the PO's answer (team log), then: ${openGate1}` : openGate1;
    }
    case 'gate1': {
      return askPo('gate1');
    }
    case 'building':
    case 'fixing': {
      return state.ticket.taskOut ? endTurn : dispatch(builder, state.ticket.no);
    }
    case 'reviewing': {
      return state.ticket.taskOut ? endTurn : dispatch(state.checkRoles[0], state.ticket.no);
    }
    case 'judgement': {
      return state.gates.gate2 === 'rejected'
        ? `decide on the PO's answer to gate2 (team log): dispatch fixes (${dispatch('builder', '<no>')}) or re-scope (${openGate1})`
        : judgement(state.ticket);
    }
    case 'gate2': {
      return state.gates.gate2 === 'open' ? askPo('gate2') : 'team gate open gate2 --material <delivery notes>';
    }
    case 'closing': {
      return 'team close';
    }
    case 'closed': {
      return '-';
    }
  }
}

function judgement(ticket: Extract<RunState, { stage: 'judgement' }>['ticket']): string {
  if (!ticket?.report) {
    return `decide: every ticket left is blocked by one that cannot pass; re-scope (${openGate1}) or ask the PO`;
  }
  // The check that did not pass, else the build: a report of another role may have come after either.
  const [role, verdict] =
    Object.entries(ticket.checks).find(([, given]) => given !== 'pass') ??
    (ticket.build ? [builder, ticket.build] : [ticket.report.role, ticket.report.verdict]);
  return `decide on ticket ${ticket.no} (${role}: ${verdict}): send back (${dispatch(role, ticket.no)}), re-scope (${openGate1}) or ask the PO`;
}
