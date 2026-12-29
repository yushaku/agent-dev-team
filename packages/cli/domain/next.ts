// Everything the Orchestrator can do now in a Run, so it never works out order itself and no report is missed.
import { builder, openWork, passed, type RunState, type TicketState } from './state.ts';

/** The PO's yes, then the PO's no. Approving gate1 lists the tickets of the plan. */
export const resolveGate = (gate: string): string =>
  `team gate resolve ${gate} --approve --answer "<answer>"${gate === 'gate1' ? ' --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket)' : ''}, or --reject --answer "<answer>"`;
const askPo = (gate: string): string => `wait for the PO, then: ${resolveGate(gate)}`;
const openGate1 = 'team gate open gate1 --material <spec>';
/** Every command but this one needs the feature's Run. */
export const startRun = (feature: string): string => `team init ${feature} --objective "<text>"`;
const dispatch = (role: string, ticket: string): string => `team dispatch ${role} --ticket ${ticket}`;

/** `line` is a literal command, or a sentence for the Orchestrator to judge; the other fields are the same facts as data. */
export type Item = {
  readonly kind: 'init' | 'judgement' | 'fix' | 'review' | 'build' | 'gate' | 'close';
  readonly line: string;
  readonly ticket?: string;
  readonly role?: string;
  readonly verdict?: string;
};

const nothingToDo = 'nothing to do; end the turn';

/** One line each, as every command prints them. */
export const itemLines = (items: readonly Item[]): string => (items.length > 0 ? items.map(({ line }) => `${line}\n`).join('') : `${nothingToDo}\n`);

/** Judgement first, then fixes, reviews, new builds, gates and close; tickets in their order. */
export function nextSteps(state: RunState): readonly Item[] {
  if (state.runId === '-') {
    return [{ kind: 'init', line: startRun(state.feature) }];
  }
  if (state.closed) {
    return [];
  }
  // An open gate is never hidden: answering the PO needs no worktree.
  const waiting = ['gate1', 'gate2'].filter((gate) => state.gates[gate] === 'open').map((gate): Item => ({ kind: 'gate', line: askPo(gate) }));
  const rest = actionable(state).filter(({ line }) => waiting.every((gate) => gate.line !== line));
  // The feature has one worker worktree: while a Task is out, only decisions can be taken.
  return [...(state.taskOut ? rest.filter(({ kind }) => kind === 'judgement') : rest), ...waiting];
}

function actionable(state: RunState): readonly Item[] {
  if (state.gates.gate1 !== 'approved') {
    return [gate1Item(state)];
  }
  if (state.gates.gate2 === 'rejected') {
    const rescope = `re-scope (${openGate1})`;
    const choice = state.taskOut ? `${rescope}; the worktree is busy, dispatch fixes later` : `dispatch fixes (${dispatch(builder, '<no>')}) or ${rescope}`;
    return [{ kind: 'judgement', line: `decide on the PO's answer to gate2 (team log): ${choice}` }];
  }
  return state.tickets.every((ticket) => passed(ticket)) ? [gate2Item(state)] : ticketItems(state);
}

function gate1Item({ gates }: RunState): Item {
  if (gates.gate1 === 'open') {
    return { kind: 'gate', line: askPo('gate1') };
  }
  return { kind: 'gate', line: gates.gate1 === 'rejected' ? `revise the spec for the PO's answer (team log), then: ${openGate1}` : openGate1 };
}

function gate2Item({ gates }: RunState): Item {
  if (gates.gate2 === 'approved') {
    return { kind: 'close', line: 'team close' };
  }
  return { kind: 'gate', line: gates.gate2 === 'open' ? askPo('gate2') : 'team gate open gate2 --material <delivery notes>' };
}

function ticketItems({ tickets, checkRoles, taskOut }: RunState): readonly Item[] {
  const work = openWork(tickets);
  const sendOut = (kind: 'fix' | 'review' | 'build', role: string, list: readonly TicketState[]): Item[] =>
    list.map(({ no }) => ({ kind, line: dispatch(role, no), ticket: no, role }));
  const items = [
    // A ticket a worker still has was already sent back.
    ...work.decide.filter((ticket) => !ticket.taskOut).map((ticket) => judgement(ticket, taskOut !== undefined)),
    ...sendOut('fix', builder, work.fix),
    ...sendOut('review', checkRoles[0], work.review),
    ...sendOut('build', builder, work.build),
  ];
  const stuck = `decide: every ticket left is blocked by one that cannot pass; re-scope (${openGate1}) or ask the PO`;
  // A Task that is out may unblock the rest.
  return items.length > 0 || taskOut ? items : [{ kind: 'judgement', line: stuck }];
}

function judgement({ no, checks, build, report }: TicketState, busy: boolean): Item {
  // The check that did not pass, else the build: a report of another role may have come after either.
  const [role, verdict] =
    Object.entries(checks).find(([, given]) => given !== 'pass') ?? (build ? [builder, build] : [report?.role ?? builder, report?.verdict ?? '']);
  const others = `re-scope (${openGate1}) or ask the PO`;
  const choice = busy ? `${others}; the worktree is busy, send back later` : `send back (${dispatch(role, no)}), ${others}`;
  const line = `decide on ticket ${no} (${role}: ${verdict}): ${choice}`;
  return { kind: 'judgement', line, ticket: no, role, verdict };
}
