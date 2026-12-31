// `team gate resolve <gate> (--approve | --reject) --answer <text>`: the PO's answer. Approving gate1 also records the tickets.
import { teamOf } from '../domain/command.ts';
import type { NewEvent } from '../domain/events.ts';
import { field } from '../domain/events.ts';
import { plan, refuse } from '../domain/plan.ts';
import type { Policy } from '../domain/policy.ts';
import { ticketNo } from '../domain/state.ts';
import type { UseCase } from '../domain/use-case.ts';

export type GateResolveInput = {
  readonly gate: string;
  readonly approve: boolean;
  readonly reject: boolean;
  readonly answer: string;
  readonly tickets: readonly TicketFlag[];
};

/** `flag` is `<path>[:<blocked-by>,...]` as given; `file` is its path made absolute. */
type TicketFlag = { readonly flag: string; readonly file: string; readonly exists: boolean };

type PlannedTicket = { readonly no: number; readonly slug: string; readonly path: string; readonly blocked_by: readonly number[] };
type Problem = { readonly message: string; readonly fix: string };

const ticketFlag = /^(?<path>(?:.*\/)?(?<no>\d{2})-(?<slug>[a-z0-9][a-z0-9-]*)\.md)(?::(?<blockers>.*))?$/;

/** The plan the `--ticket` flags describe, from the file names alone; each path is absolute. */
function readTickets(flags: readonly TicketFlag[]): readonly PlannedTicket[] | Problem {
  const tickets: PlannedTicket[] = [];
  for (const { flag, file } of flags) {
    const { path, no, slug, blockers } = ticketFlag.exec(flag)?.groups ?? {};
    if (!path) {
      return {
        message: `--ticket "${flag}" does not name a NN-slug.md file`,
        fix: '--ticket <path>/02-ui.md, or <path>/02-ui.md:01 when it waits for ticket 01',
      };
    }
    const same = tickets.find((ticket) => ticket.no === Number(no));
    if (same) {
      return { message: `ticket ${no} is given twice: ${same.path} and ${file}`, fix: 'give each ticket its own number and one --ticket' };
    }
    // `blockers` is absent without a colon; '' after a bare colon is a blocker that matches no ticket.
    const blocked_by = (blockers as string | undefined)?.split(',').map((blocker) => (/^\d+$/.test(blocker) ? Number(blocker) : Number.NaN)) ?? [];
    tickets.push({ no: Number(no), slug, path: file, blocked_by });
  }
  const numbers = new Set(tickets.map(({ no }) => no));
  const stray = tickets.find(({ blocked_by }) => blocked_by.some((no) => !numbers.has(no)));
  return stray
    ? {
        message: `ticket ${ticketNo(stray.no)} is blocked by a ticket that is not in the plan`,
        fix: `after the colon of ${stray.path}, use numbers from: ${[...numbers].map(ticketNo).join(', ')}; or add the missing --ticket`,
      }
    : tickets;
}

const isProblem = (read: readonly PlannedTicket[] | Problem): read is Problem => 'message' in read;

const dropsTicketInFlight: Policy<GateResolveInput> = {
  id: 'plan-drops-ticket-in-flight',
  severity: 'warn',
  check: ({ state }, { gate, approve, tickets }) => {
    const read = readTickets(tickets);
    if (gate !== 'gate1' || !approve || isProblem(read)) {
      return;
    }
    const kept = new Set(read.map(({ no }) => ticketNo(no)));
    // Every Task out, replaced ones too: its worker runs until it reports or ends.
    const removed = new Set(state.tickets.map(({ no }) => no).filter((no) => !kept.has(no)));
    const dropped = state.tasksOut.filter(({ ticket }) => removed.has(ticket));
    return dropped.length > 0
      ? {
          message: `the new plan drops a ticket a worker still has: ${dropped.map(({ ticket, role, id }) => `${ticket} (${role} ${id})`).join(', ')}`,
          fix: 'keep it in the plan with its --ticket, or stop its worker',
        }
      : undefined;
  },
};

/** The flags that do not fit together, or undefined. */
function flagProblem({ gate, approve, reject, tickets }: GateResolveInput): Problem | undefined {
  if (approve === reject) {
    return { message: approve ? '--approve and --reject exclude each other' : "the PO's decision is missing", fix: 'pass one of --approve or --reject' };
  }
  const plans = gate === 'gate1' && approve;
  if (plans && tickets.length === 0) {
    return { message: 'approving gate1 needs the tickets of the plan', fix: 'add --ticket <path>/NN-slug.md[:<blocked-by>,...] for each ticket' };
  }
  return !plans && tickets.length > 0
    ? { message: `--ticket does not go with ${reject ? 'a rejection' : gate}`, fix: 'leave out --ticket; only gate1 --approve records tickets' }
    : undefined;
}

/** As the event keeps it: from the main checkout, or absolute for a file outside it. */
const stored = (mainCheckout: string, file: string): string => (file.startsWith(`${mainCheckout}/`) ? file.slice(mainCheckout.length + 1) : file);

export const gateResolve: UseCase<GateResolveInput> = {
  name: 'gate resolve',
  policies: [dropsTicketInFlight],
  decide: ({ state, events, mainCheckout }, input) => {
    const { gate, approve, answer } = input;
    const opened = events.findLast((event) => event.type === 'gate.opened' && field(event, 'gate') === gate);
    if (state.gates[gate] !== 'open' || !opened) {
      return refuse(`${gate} is not open`, `open it first: ${teamOf(state.feature)('gate open <gate1 or gate2>')} --material <path>`);
    }
    const tickets = readTickets(input.tickets);
    const problem = flagProblem(input) ?? (isProblem(tickets) ? tickets : undefined);
    if (problem) {
      return refuse(problem.message, problem.fix);
    }
    const missing = input.tickets.find(({ exists }) => !exists);
    if (missing) {
      return refuse(`no ticket file at ${missing.file}`, 'correct --ticket; a relative path starts at the current directory');
    }
    const base = { v: 1, feature: state.feature, runId: state.runId } as const;
    const resolved: NewEvent = { ...base, type: 'gate.resolved', actor: 'po', data: { gate, answer, approved: approve } };
    const planned: NewEvent = {
      ...base,
      type: 'tickets.planned',
      actor: 'orchestrator',
      idemKey: `tickets:${state.feature}:${String(opened.seq)}`,
      data: { tickets: isProblem(tickets) ? [] : tickets.map((ticket) => ({ ...ticket, path: stored(mainCheckout, ticket.path) })) },
    };
    return plan(gate === 'gate1' && approve ? [resolved, planned] : [resolved]);
  },
};
