// The next command for a Run, so the Orchestrator never works out order itself.
import type { RunState } from './state.ts';

const endTurn = 'end the turn; the worker wakes you with team submit';
const askPo = (gate: string): string => `wait for the PO, then: team gate resolve ${gate} --answer "<answer>"`;
const dispatch = (role: string, ticket: string): string => `team dispatch ${role} --ticket ${ticket}`;

export function nextStep(state: RunState): string {
  switch (state.stage) {
    case 'planning': {
      return 'team gate open gate1 --material <spec>';
    }
    case 'gate1': {
      return askPo('gate1');
    }
    case 'building':
    case 'fixing': {
      return state.ticket.taskOut ? endTurn : dispatch('builder', state.ticket.no);
    }
    case 'reviewing': {
      return state.ticket.taskOut ? endTurn : dispatch('reviewer', state.ticket.no);
    }
    case 'judgement': {
      return judgement(state.ticket);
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
    return 'decide: every ticket left is blocked by one that cannot pass; re-scope (team gate open gate1 --material <spec>) or ask the PO';
  }
  const { role, verdict } = ticket.report;
  return `decide on ticket ${ticket.no} (${role}: ${verdict}): send back (${dispatch(role, ticket.no)}), re-scope (team gate open gate1 --material <spec>) or ask the PO`;
}
