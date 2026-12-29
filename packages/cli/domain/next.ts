// Everything the Orchestrator can do now in a Run, so it never works out order itself and no report is missed.
import { builder, openWork, passed, type RunState, type TicketState, type Waiting } from './state.ts';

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
  readonly kind: 'init' | 'waiting' | 'ended' | 'judgement' | 'fix' | 'review' | 'build' | 'gate' | 'close';
  readonly line: string;
  readonly ticket?: string;
  readonly role?: string;
  readonly verdict?: string;
};

const nothingToDo = 'nothing to do; end the turn';

/** One line each, as every command prints them. */
export const itemLines = (items: readonly Item[]): string => (items.length > 0 ? items.map(({ line }) => `${line}\n`).join('') : `${nothingToDo}\n`);

const orcaCommand = 'orca orchestration';
const readWorker = (dispatchId: string): string => `${orcaCommand} worker-read --dispatch ${dispatchId}`;

function answer(waiting: Waiting, runId: string): string {
  const { dispatchId } = waiting;
  if (waiting.on === 'question') {
    const read = `${orcaCommand} inbox --terminal run:${runId} --pending-questions --full`;
    return `asks a question; read: ${read}, then: ${orcaCommand} reply --id ${waiting.messageId} --run ${runId} --body "<answer>"`;
  }
  const read = readWorker(dispatchId);
  if (waiting.on === 'approval' && waiting.prompt) {
    const { id, title, approvable } = waiting.prompt;
    const decide = (command: string, reason: string): string => `${orcaCommand} ${command} --dispatch ${dispatchId} --prompt ${id} --reason "<${reason}>"`;
    const allow = approvable ? `${decide('approve', 'why it is safe')}, or ` : '';
    const otherwise = approvable ? '' : `, or ask the PO to allow it in the worker's chat`;
    return `waits for permission ("${title}"); read: ${read}, then: ${allow}${decide('deny', 'what to do instead')}${otherwise}`;
  }
  return `waits on ${waiting.on === 'input' ? 'a prompt' : 'permission'}; read: ${read}, then ask the PO to answer it in the worker's chat`;
}

function waitingItem(waiting: Waiting, runId: string): Item {
  const { dispatchId, ticket, role } = waiting;
  const who = ticket && role ? `${ticket} ${role} (${dispatchId})` : `worker ${dispatchId}`;
  return { kind: 'waiting', line: `${who} ${answer(waiting, runId)}`, ...(ticket && { ticket }), ...(role && { role }) };
}

const noSlot = 'no agent slot is free';

/** The first `free` of them carry their dispatch. */
const endedItems = (tickets: readonly TicketState[], free: number): Item[] =>
  tickets
    .flatMap(({ no, lost }) => (lost ? [{ no, ...lost }] : []))
    .map(({ no, role, status, dispatchId }, index) => {
      const retry = index < free ? `then: ${dispatch(role, no)}` : `${noSlot}, start it again later`;
      const line = `${no} ${role}: worker ended without team submit (${status}); read: ${readWorker(dispatchId)}, ${retry}`;
      return { kind: 'ended', line, ticket: no, role };
    });

const sendsOut = new Set<Item['kind']>(['fix', 'review', 'build']);

/**
 * Waiting workers and ended ones first, then judgement, then fixes, reviews, new builds, gates and close; tickets in their order.
 * No more dispatches than the slots `maxAgents` leaves free.
 */
export function nextSteps(state: RunState, maxAgents: number): readonly Item[] {
  if (state.runId === '-') {
    return [{ kind: 'init', line: startRun(state.feature) }];
  }
  if (state.closed) {
    return [];
  }
  const free = Math.max(0, maxAgents - state.tasksOut.length);
  const ended = endedItems(state.tickets, free);
  const fromOrca = [...state.waiting.map((waiting) => waitingItem(waiting, state.runId)), ...ended];
  // An open gate is never hidden: answering the PO needs no agent.
  const waiting = ['gate1', 'gate2'].filter((gate) => state.gates[gate] === 'open').map((gate): Item => ({ kind: 'gate', line: askPo(gate) }));
  const rest = actionable(state, free).filter(({ line }) => waiting.every((gate) => gate.line !== line));
  const dispatches = new Set(rest.filter(({ kind }) => sendsOut.has(kind)).slice(0, Math.max(0, free - ended.length)));
  // Gates and close cover all the work: they wait until no worker is out.
  const allowed = rest.filter((item) => (sendsOut.has(item.kind) ? dispatches.has(item) : item.kind === 'judgement' || state.tasksOut.length === 0));
  return [...fromOrca, ...allowed, ...waiting];
}

function actionable(state: RunState, free: number): readonly Item[] {
  if (state.gates.gate1 !== 'approved') {
    return [gate1Item(state)];
  }
  if (state.gates.gate2 === 'rejected') {
    const rescope = `re-scope (${openGate1})`;
    const choice = free === 0 ? `${rescope}; ${noSlot}, dispatch fixes later` : `dispatch fixes (${dispatch(builder, '<no>')}) or ${rescope}`;
    return [{ kind: 'judgement', line: `decide on the PO's answer to gate2 (team log): ${choice}` }];
  }
  return state.tickets.every((ticket) => passed(ticket)) ? [gate2Item(state)] : ticketItems(state, free);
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

function ticketItems({ tickets, checkRoles, tasksOut }: RunState, free: number): readonly Item[] {
  const work = openWork(tickets);
  const sendOut = (kind: 'fix' | 'review' | 'build', role: string, list: readonly TicketState[]): Item[] =>
    // A lost ticket's own item carries its dispatch; one with a worker out takes no second one.
    list.filter(({ lost, taskOut }) => !lost && !taskOut).map(({ no }) => ({ kind, line: dispatch(role, no), ticket: no, role }));
  const items = [
    // A ticket a worker still has was already sent back.
    ...work.decide.filter((ticket) => !ticket.taskOut && !ticket.lost).map((ticket) => judgement(ticket, free === 0)),
    ...sendOut('fix', builder, work.fix),
    ...sendOut('review', checkRoles[0], work.review),
    ...sendOut('build', builder, work.build),
  ];
  const stuck = `decide: every ticket left is blocked by one that cannot pass; re-scope (${openGate1}) or ask the PO`;
  // A Task that is out may unblock the rest.
  return items.length > 0 || tasksOut.length > 0 || tickets.some(({ lost }) => lost) ? items : [{ kind: 'judgement', line: stuck }];
}

function judgement({ no, checks, build, report }: TicketState, busy: boolean): Item {
  // The check that did not pass, else the build: a report of another role may have come after either.
  const [role, verdict] =
    Object.entries(checks).find(([, given]) => given !== 'pass') ?? (build ? [builder, build] : [report?.role ?? builder, report?.verdict ?? '']);
  const others = `re-scope (${openGate1}) or ask the PO`;
  const choice = busy ? `${others}; ${noSlot}, send back later` : `send back (${dispatch(role, no)}), ${others}`;
  const line = `decide on ticket ${no} (${role}: ${verdict}): ${choice}`;
  return { kind: 'judgement', line, ticket: no, role, verdict };
}
