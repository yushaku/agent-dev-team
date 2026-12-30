// Everything the Orchestrator can do now in a Run, so it never works out order itself and no report is missed.
import type { ProjectConfig } from './config.ts';
import { absent, dueTickets, integration, type Obstacle, worktreeAhead, worktreeOfTicket } from './integrate.ts';
import type { Delivery } from './snapshot.ts';
import { builder, holderOf, landed, openWork, passed, type RunState, type TicketState, unmerged, type Waiting } from './state.ts';
import { trackerOps } from './tracker.ts';

/** Writes a `team` command from its words; with a feature, the command names it. */
type Cli = (command: string) => string;
const cli =
  (feature?: string): Cli =>
  (command) =>
    feature === undefined ? `team ${command}` : `team ${command} --feature ${feature}`;

/** The PO's yes, then the PO's no. Approving gate1 lists the tickets of the plan. */
export const resolveGate = (gate: string, team: Cli = cli()): string =>
  `${team(`gate resolve ${gate}`)} --approve --answer "<answer>"${gate === 'gate1' ? ' --ticket <path/NN-slug.md>[:<blocked-by>,...] (one per ticket)' : ''}, or --reject --answer "<answer>"`;
const askPo = (gate: string, team: Cli): string => `wait for the PO, then: ${resolveGate(gate, team)}`;
const openGate1 = (team: Cli): string => `${team('gate open gate1')} --material <spec>`;
/** Every command but this one needs the feature's Run. */
export const startRun = (feature: string): string => `team init ${feature} --objective "<text>"`;
const dispatch = (team: Cli, role: string, ticket: string): string => team(`dispatch ${role} --ticket ${ticket}`);

/** `line` is a literal command, or a sentence for the Orchestrator to judge; the other fields are the same facts as data. */
export type Item = {
  readonly kind: 'init' | 'waiting' | 'ended' | 'tracker' | 'judgement' | 'integrate' | 'conflict' | 'fix' | 'review' | 'build' | 'gate' | 'close';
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

const noSlot = 'no agent slot is left';

/**
 * The free slots, one worker per worktree, so that a listed dispatch is never refused. `claim` takes one for the ticket
 * or says why none can; `free` is how many are left.
 */
function slots(state: RunState, maxAgents: number) {
  let free = Math.max(0, maxAgents - state.tasksOut.length);
  const claimed = new Set<string>();
  return {
    free: () => free,
    claim: (no: string): string | undefined => {
      const worktree = state.workspaces[no] ?? `ticket ${no}`;
      if (holderOf(state, no) || claimed.has(worktree)) {
        return 'its worktree is in use';
      }
      if (free === 0) {
        return noSlot;
      }
      free -= 1;
      claimed.add(worktree);
      return;
    },
  };
}

type Slots = ReturnType<typeof slots>;

const endedItems = (team: Cli, tickets: readonly TicketState[], { claim }: Slots): Item[] =>
  tickets
    .flatMap(({ no, lost }) => (lost ? [{ no, ...lost }] : []))
    .map(({ no, role, status, dispatchId }) => {
      const busy = claim(no);
      const retry = busy ? `${busy}, start it again later` : `then: ${dispatch(team, role, no)}`;
      const line = `${no} ${role}: worker ended without team submit (${status}); read: ${readWorker(dispatchId)}, ${retry}`;
      return { kind: 'ended', line, ticket: no, role };
    });

const integrate = (team: Cli, ticket: string): string => team(`integrate --ticket ${ticket}`);

function obstacleLine(team: Cli, no: string, obstacle: Exclude<Obstacle, { on: 'conflict' }>): string {
  switch (obstacle.on) {
    case 'checked-out': {
      return `ticket ${no} passed but ${obstacle.branch} is checked out at ${obstacle.at}; switch that worktree to another branch, then: ${integrate(team, no)}`;
    }
    case 'no-branch': {
      return `ticket ${no} passed but ${obstacle.branch} does not exist; restore it, then: ${integrate(team, no)}`;
    }
    case 'git': {
      return `ticket ${no} passed but Git cannot merge it (${obstacle.error}); repair its history, then: ${integrate(team, no)}`;
    }
    case 'no-commit': {
      return `ticket ${no} passed but no report names the commit that passed; ${dispatch(team, 'reviewer', no)}`;
    }
  }
}

/** A conflict goes back to the ticket's builder; the rest is the Orchestrator's to do. */
function mergeItems(team: Cli, state: RunState, delivery: Delivery | undefined, { claim }: Slots): Item[] {
  if (!delivery) {
    return [];
  }
  return dueTickets(state, delivery).flatMap(({ no }): Item[] => {
    const step = integration(state, delivery, no);
    if (!('on' in step)) {
      return [{ kind: 'integrate', line: integrate(team, no), ticket: no }];
    }
    if (step.on !== 'conflict') {
      return [{ kind: 'integrate', line: obstacleLine(team, no, step), ticket: no }];
    }
    return claim(no) ? [] : [{ kind: 'conflict', line: dispatch(team, builder, no), ticket: no, role: builder }];
  });
}

/** What Git shows that the events do not: a ticket whose history cannot be compared, or commits made after a pass. */
function strayItems(team: Cli, state: RunState, delivery: Delivery | undefined, { claim }: Slots): Item[] {
  const merging = new Set(dueTickets(state, delivery).map(({ no }) => no));
  return state.tickets.flatMap((ticket): Item[] => {
    const { no } = ticket;
    const work = delivery?.tickets[no];
    const worktree = worktreeOfTicket(state, delivery, no);
    // Also with a worker on it: nothing else says what is wrong with its worktree.
    if (worktree?.error) {
      const line = `ticket ${no}: Git cannot read its worktree ${worktree.path} (${worktree.error}); repair it`;
      return [{ kind: 'judgement', line, ticket: no }];
    }
    if (!work || holderOf(state, no) || ticket.lost) {
      return [];
    }
    if (work.error) {
      const line = `ticket ${no}: Git cannot compare it with ${delivery.branch} (${work.error}); repair the history in ${state.workspaces[no]}`;
      return merging.has(no) ? [] : [{ kind: 'judgement', line, ticket: no }];
    }
    const ahead = worktreeAhead(state, delivery, no);
    if (!passed(ticket) || !ahead?.head || ahead.merged || ahead.head === work.commit) {
      return [];
    }
    const busy = claim(no);
    const review = busy ? `${busy}, have them reviewed later` : `have them reviewed (${dispatch(team, builder, no)})`;
    const line = `ticket ${no} has commits after the ones that passed, in ${ahead.path}: ${review}, or drop them`;
    return [{ kind: 'judgement', line, ticket: no }];
  });
}

const sendsOut = new Set<Item['kind']>(['integrate', 'conflict', 'fix', 'review', 'build']);

/**
 * Waiting workers and ended ones first, then pending tracker ops, then integrations and conflicts, judgement, fixes, reviews, new builds, gates and close;
 * tickets in their order. The slots `maxAgents` leaves free go to ended, conflict, fix, review and build in that order;
 * a judgement's send back gets what is left. `feature`: every `team` command names it.
 */
export function nextSteps(state: RunState, config: Pick<ProjectConfig, 'maxAgents' | 'tracker'>, delivery?: Delivery, feature?: string): readonly Item[] {
  const { maxAgents, tracker } = config;
  const team = cli(feature);
  if (state.runId === '-') {
    return [{ kind: 'init', line: startRun(state.feature) }];
  }
  if (state.closed) {
    return [];
  }
  const free = slots(state, maxAgents);
  const fromOrca = [...state.waiting.map((waiting) => waitingItem(waiting, state.runId)), ...endedItems(team, state.tickets, free)];
  // An open gate is never hidden: answering the PO needs no agent.
  const waiting = ['gate1', 'gate2'].filter((gate) => state.gates[gate] === 'open').map((gate): Item => ({ kind: 'gate', line: askPo(gate, team) }));
  const rest = actionable(team, state, free, delivery).filter(({ line }) => waiting.every((gate) => gate.line !== line));
  // Gates and close cover all the work: they wait until no worker is out.
  const allowed = rest.filter(({ kind }) => sendsOut.has(kind) || kind === 'judgement' || state.tasksOut.length === 0);
  // Holds back nothing. No main checkout: only the count of ops matters here, not their arguments.
  const owed: Item[] = trackerOps(state, tracker, '').length > 0 ? [{ kind: 'tracker', line: `tracker ops are pending: ${team('tracker pending')}` }] : [];
  return [...fromOrca, ...owed, ...allowed, ...waiting];
}

function actionable(team: Cli, state: RunState, free: Slots, delivery: Delivery | undefined): readonly Item[] {
  if (state.gates.gate1 !== 'approved') {
    return [gate1Item(team, state)];
  }
  const merges = [...mergeItems(team, state, delivery, free), ...strayItems(team, state, delivery, free)];
  if (state.gates.gate2 === 'rejected') {
    const rescope = `re-scope (${openGate1(team)})`;
    const choice = free.free() === 0 ? `${rescope}; ${noSlot}, dispatch fixes later` : `dispatch fixes (${dispatch(team, builder, '<no>')}) or ${rescope}`;
    return [...merges, { kind: 'judgement', line: `decide on the PO's answer to gate2 (${team('log')}): ${choice}` }];
  }
  if (!state.tickets.every((ticket) => landed(ticket, state.workspaces))) {
    return [...merges, ...ticketItems(team, state, free, delivery)];
  }
  // A merge to do comes before the gate; the rest is listed beside it.
  return dueTickets(state, delivery).length > 0 ? merges : [...merges, gate2Item(team, state)];
}

function gate1Item(team: Cli, { gates }: RunState): Item {
  if (gates.gate1 === 'open') {
    return { kind: 'gate', line: askPo('gate1', team) };
  }
  const open = openGate1(team);
  return { kind: 'gate', line: gates.gate1 === 'rejected' ? `revise the spec for the PO's answer (${team('log')}), then: ${open}` : open };
}

function gate2Item(team: Cli, { gates }: RunState): Item {
  if (gates.gate2 === 'approved') {
    return { kind: 'close', line: team('close') };
  }
  return { kind: 'gate', line: gates.gate2 === 'open' ? askPo('gate2', team) : `${team('gate open gate2')} --material <delivery notes>` };
}

function ticketItems(team: Cli, { tickets, checkRoles, tasksOut, workspaces }: RunState, { claim }: Slots, delivery: Delivery | undefined): readonly Item[] {
  const work = openWork(tickets, workspaces);
  // As `ticket-blocked` sees it: a blocker the branch lost holds back a ticket not yet started.
  const startable = work.build.filter(({ no, blockedBy }) => Object.hasOwn(workspaces, no) || !blockedBy.some((other) => absent(delivery, other)));
  const sendOut = (kind: 'fix' | 'review' | 'build', role: string, list: readonly TicketState[]): Item[] =>
    // A lost ticket's own item carries its dispatch; one with a worker out takes no second one.
    list.filter(({ lost, taskOut, no }) => !lost && !taskOut && !claim(no)).map(({ no }) => ({ kind, line: dispatch(team, role, no), ticket: no, role }));
  const sent = [...sendOut('fix', builder, work.fix), ...sendOut('review', checkRoles[0], work.review), ...sendOut('build', builder, startable)];
  // Claimed after them, listed before them. A ticket a worker still has was already sent back.
  const decide = work.decide.filter((ticket) => !ticket.taskOut && !ticket.lost).map((ticket) => judgement(team, ticket, claim(ticket.no)));
  const items = [...decide, ...sent];
  const stuck = `decide: every ticket left is blocked by one that cannot pass; re-scope (${openGate1(team)}) or ask the PO`;
  // A Task that is out or a ticket about to merge may unblock the rest.
  const moving = tasksOut.length > 0 || tickets.some((ticket) => ticket.lost ?? (unmerged(ticket, workspaces) || absent(delivery, ticket.no)));
  return items.length > 0 || moving ? items : [{ kind: 'judgement', line: stuck }];
}

function judgement(team: Cli, { no, checks, build, report }: TicketState, busy: string | undefined): Item {
  // The check that did not pass, else the build: a report of another role may have come after either.
  const [role, verdict] =
    Object.entries(checks).find(([, given]) => given !== 'pass') ?? (build ? [builder, build] : [report?.role ?? builder, report?.verdict ?? '']);
  const others = `re-scope (${openGate1(team)}) or ask the PO`;
  const choice = busy ? `${others}; ${busy}, send back later` : `send back (${dispatch(team, role, no)}), ${others}`;
  const line = `decide on ticket ${no} (${role}: ${verdict}): ${choice}`;
  return { kind: 'judgement', line, ticket: no, role, verdict };
}
