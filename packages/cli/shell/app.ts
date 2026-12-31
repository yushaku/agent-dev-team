// The command line: argv → a use case through the pipeline. Flags and help live here, logic does not.
import { buildApplication, buildCommand, buildRouteMap, type CommandContext, run, type StricliProcess } from '@stricli/core';
import { close } from '../usecases/close.ts';
import { teamOf } from '../domain/command.ts';
import { itemLines } from '../domain/next.ts';
import { dispatch } from '../usecases/dispatch.ts';
import { gateOpen } from '../usecases/gate-open.ts';
import { init } from '../usecases/init.ts';
import { inboxLines, inboxList } from '../usecases/inbox-list.ts';
import { inboxTriage, type TriageInput } from '../usecases/inbox-triage.ts';
import { integrate } from '../usecases/integrate.ts';
import { log, logLine } from '../usecases/log.ts';
import { retroAdd, type RetroAddInput } from '../usecases/retro-add.ts';
import { findingLines, retroList } from '../usecases/retro-list.ts';
import { next } from '../usecases/next.ts';
import { status } from '../usecases/status.ts';
import { trackerDone } from '../usecases/tracker-done.ts';
import { trackerLink } from '../usecases/tracker-link.ts';
import { pendingLines, trackerPending } from '../usecases/tracker-pending.ts';
import type { Deps } from './deps.ts';
import { runGateResolve } from './gate-resolve.ts';
import { catchUp, instrumented } from './instrument.ts';
import { complain, refused, rejected } from './observe.ts';
import { readEvents, readInbox, runCommand, runQuery, runQueryAll, runInbox } from './pipeline.ts';
import { runSubmit, type SubmitFlags } from './submit.ts';

type AppContext = CommandContext & { readonly process: StricliProcess; readonly deps: Deps };

type QueryFlags = { readonly feature?: string; readonly json?: boolean };
type CommandFlags = { readonly feature?: string; readonly override?: readonly string[]; readonly because?: string };

const featureFlag = {
  feature: {
    kind: 'parsed',
    parse: String,
    brief: 'Feature (default: TEAM_FEATURE, then the Run on the current branch, then the only open Run)',
    optional: true,
  },
} as const;

/** Read commands: no policy runs, so no override. */
const queryFlags = { ...featureFlag, json: { kind: 'boolean', brief: 'Print as JSON', optional: true } } as const;

/** Write commands: a `deny` policy can be passed with a recorded reason. */
const commandFlags = {
  ...featureFlag,
  override: { kind: 'parsed', parse: String, brief: 'Policy id to go past, with --because', optional: true, variadic: true },
  because: { kind: 'parsed', parse: String, brief: 'Why the overrides are right; recorded for the retro', optional: true },
} as const;

function options(flags: CommandFlags) {
  const overrides = new Map((flags.override ?? []).map((id) => [id, flags.because ?? ''] as const));
  if (overrides.size > 0 && !flags.because) {
    throw new Error('--override needs --because "<why>"');
  }
  return { feature: flags.feature, overrides };
}

/**
 * One command, one trace, `team <name>`. A failing Orca, git or store call ends the command with one line, not a stack trace.
 */
async function reported(context: AppContext, name: string, work: () => Promise<number | undefined>): Promise<void> {
  context.process.exitCode = await context.deps.telemetry.command(name, async () => {
    try {
      return (await work()) ?? 0;
    } catch (error) {
      complain(context.deps, { message: (error as Error).message });
      return 1;
    }
  });
}

const statusCommand = buildCommand<QueryFlags, [], AppContext>({
  func(flags) {
    return reported(this, 'status', async () => {
      const view = await runQuery(this.deps, status, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(view)}\n` : `${view.feature} (${view.runId}): ${view.stage}\n${itemLines(view.next)}`);
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: 'Stage, gates, Tasks and what team next lists' },
});

/** Every open Run's items under its own heading; a Run with none is left out. */
async function nextOfAll(deps: Deps, json: boolean): Promise<number> {
  const runs = await runQueryAll(deps, next);
  const listed = runs.flatMap((run) => ('view' in run && run.view.length > 0 ? [run] : []));
  const failed = runs.flatMap((run) => ('error' in run ? [run] : []));
  for (const { feature, error } of failed) {
    complain(deps, { message: `feature "${feature}": ${error}`, fix: teamOf(feature)('next') });
  }
  if (json) {
    deps.io.out(`${JSON.stringify(listed.flatMap(({ feature, view }) => view.map((item) => ({ feature, ...item }))))}\n`);
  } else if (listed.length > 0) {
    deps.io.out(listed.map(({ feature, runId, view }) => `${feature} (${runId}):\n${itemLines(view)}`).join(''));
  } else if (failed.length === 0) {
    deps.io.out(itemLines([]));
  }
  return failed.length > 0 ? 1 : 0;
}

const nextCommand = buildCommand<QueryFlags & { readonly all?: boolean }, [], AppContext>({
  func(flags) {
    return reported(this, 'next', async () => {
      if (flags.all) {
        return flags.feature === undefined
          ? nextOfAll(this.deps, flags.json ?? false)
          : refused(this.deps, '--all lists every open Run', 'leave out --feature, or --all');
      }
      const items = await runQuery(this.deps, next, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(items)}\n` : itemLines(items));
      return 0;
    });
  },
  parameters: {
    flags: { ...queryFlags, all: { kind: 'boolean', brief: 'Every open Run', optional: true, withNegated: false } },
  },
  docs: { brief: 'Everything to do now, one command or judgement per line, judgement first' },
});

const logCommand = buildCommand<QueryFlags, [], AppContext>({
  func(flags) {
    return reported(this, 'log', async () => {
      const events = await runQuery(this.deps, log, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(events)}\n` : events.map((event) => `${logLine(event)}\n`).join(''));
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: 'Every event of the feature, oldest first' },
});

type RetroAddFlags = Pick<CommandFlags, 'feature'> & RetroAddInput;

const text = (brief: string) => ({ kind: 'parsed', parse: String, brief }) as const;

const retroAddCommand = buildCommand<RetroAddFlags, [], AppContext>({
  func(flags) {
    const { scope, key, problem, evidence, proposal } = flags;
    return reported(this, 'retro add', () => runCommand(this.deps, retroAdd, { scope, key, problem, evidence, proposal }, { feature: flags.feature }));
  },
  parameters: {
    flags: {
      ...featureFlag,
      scope: text('team (the shared flow) or project (this repo)'),
      key: text('Slug naming the problem, the same each time it recurs, e.g. slow-gate'),
      problem: text('What went wrong'),
      evidence: text('Where it shows: file, line, count'),
      proposal: text('The change that would stop it'),
    },
  },
  docs: {
    brief: "Record a retro finding for the feature's Run, open or closed",
    fullDescription:
      "Record a retro finding (event retro.finding) for the feature's Run; a closed Run needs --feature unless it is on the current branch. " +
      'The same finding again is recorded once. A team-scoped one also goes to the team inbox (team inbox); when that store cannot be written ' +
      'the finding stays recorded and a rerun delivers it. Refused on another scope, a key that is not a lowercase slug, an empty text, or a feature without a Run.',
  },
});

const retroListCommand = buildCommand<QueryFlags & { readonly all?: boolean }, [], AppContext>({
  func(flags) {
    return reported(this, 'retro list', async () => {
      if (flags.all && flags.feature !== undefined) {
        return refused(this.deps, '--all lists every feature', 'leave out --feature, or --all');
      }
      const events = await readEvents(this.deps, { feature: flags.feature, all: flags.all });
      if (typeof events === 'number') {
        return events;
      }
      const groups = retroList(events);
      this.deps.io.out(flags.json ? `${JSON.stringify(groups)}\n` : findingLines(groups));
      return 0;
    });
  },
  parameters: {
    flags: { ...queryFlags, all: { kind: 'boolean', brief: 'Every feature of this repo; refused with --feature', optional: true, withNegated: false } },
  },
  docs: { brief: 'Retro findings grouped by key, most frequent first' },
});

const inboxListCommand = buildCommand<{ readonly json?: boolean }, [], AppContext>({
  func(flags) {
    return reported(this, 'inbox', async () => {
      const items = inboxList(await readInbox(this.deps));
      this.deps.io.out(flags.json ? `${JSON.stringify(items)}\n` : inboxLines(items));
      return 0;
    });
  },
  parameters: { flags: { json: queryFlags.json } },
  docs: {
    brief: 'Team-scoped findings of every project, grouped by key, most frequent first',
    fullDescription:
      "List the team repo's inbox ($AGENT_TEAM_HOME, default ~/.agents/teams): team-scoped retro findings of every project, grouped by key, " +
      'most frequent first. An item is open, triaged (a feature takes it) or handled (that Run is closed); declined ones are left out.',
  },
});

type TriageFlags = { readonly feature?: string; readonly decline?: boolean; readonly because?: string };

const inboxTriageCommand = buildCommand<TriageFlags, [string], AppContext>({
  func({ feature, decline = false, because }, key) {
    const input: TriageInput = { key, feature, decline, because };
    return reported(this, 'inbox triage', () => runInbox(this.deps, (items) => inboxTriage(items, input)));
  },
  parameters: {
    flags: {
      feature: { kind: 'parsed', parse: String, brief: 'The feature of the team repo that handles it', optional: true },
      decline: { kind: 'boolean', brief: 'Close it: nothing will be done', optional: true, withNegated: false },
      because: { kind: 'parsed', parse: String, brief: 'With --decline: why', optional: true },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'A key team inbox lists', parse: String, placeholder: 'key' }] },
  },
  docs: {
    brief: 'Give an inbox item to a feature, or decline it',
    fullDescription:
      'Record what happens to an inbox item; the latest triage of a key counts. ' +
      'Refused on an unknown key, on both or neither of --feature and --decline, and on --decline without --because.',
  },
});

const trackerPendingCommand = buildCommand<QueryFlags, [], AppContext>({
  func(flags) {
    return reported(this, 'tracker pending', async () => {
      const ops = await runQuery(this.deps, trackerPending, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(ops)}\n` : pendingLines(ops));
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: {
    brief: 'The tracker writes the Run owes, each as the Jizen MCP call to make and the command that records it',
    fullDescription:
      'List the tracker writes the Run owes (tracker.type jizen with write: true; none otherwise). Make each Jizen MCP call, then run its done command. ' +
      'A ticket with no task gets a create op when tracker.create is true; its other ops wait until it has one. ' +
      'Of its statuses only the latest is listed: in_progress from its first dispatch, awaiting_review once integrated. ' +
      'Each pass or changes requested of a check role is a comment. ' +
      'Each integration is a work log: the agent time since the one before is shown, and the PO chooses the hours to log.',
  },
});

const trackerDoneCommand = buildCommand<CommandFlags & { readonly task?: string; readonly hours?: number }, [string], AppContext>({
  func(flags, op) {
    const { task, hours } = flags;
    return reported(this, 'tracker done', () => runCommand(this.deps, trackerDone, { op, task, hours }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      task: { kind: 'parsed', parse: String, brief: 'For a create op: the id create_task returned', placeholder: 'id', optional: true },
      hours: { kind: 'parsed', parse: Number, brief: 'For a work log op: the hours the PO chose', placeholder: 'h', optional: true },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'An op team tracker pending lists', parse: String, placeholder: 'op' }] },
  },
  docs: {
    brief: 'Record that the call of a pending op was made',
    fullDescription:
      'Record (event tracker.synced) that the call of a pending op was made. Refused on an op that is not pending, ' +
      'on a create op without --task, on a work log op without --hours in (0, 24] with at most 2 decimals, and on either flag with any other op.',
  },
});

const trackerLinkCommand = buildCommand<CommandFlags, [string, string], AppContext>({
  func(flags, ticket, task) {
    return reported(this, 'tracker link', () => runCommand(this.deps, trackerLink, { ticket, task }, options(flags)));
  },
  parameters: {
    flags: commandFlags,
    positional: {
      kind: 'tuple',
      parameters: [
        { brief: 'Ticket number in the plan, e.g. 01', parse: String, placeholder: 'ticket' },
        { brief: 'The id of its Jizen task', parse: String, placeholder: 'taskId' },
      ],
    },
  },
  docs: {
    brief: 'Tie a ticket to a Jizen task that exists',
    fullDescription: 'Tie a ticket to an existing Jizen task; the latest link counts. Refused for a ticket that is not in the plan, or an empty task id.',
  },
});

const gateOpenCommand = buildCommand<CommandFlags & { readonly material: string }, [string], AppContext>({
  func(flags, gate) {
    return reported(this, 'gate open', () => runCommand(this.deps, gateOpen, { gate, material: flags.material }, options(flags)));
  },
  parameters: {
    flags: { ...commandFlags, material: { kind: 'parsed', parse: String, brief: 'What the PO decides on' } },
    positional: { kind: 'tuple', parameters: [{ brief: 'gate1 or gate2', parse: String, placeholder: 'gate' }] },
  },
  docs: { brief: 'Open a PO gate' },
});

type GateResolveFlags = CommandFlags & {
  readonly approve?: boolean;
  readonly reject?: boolean;
  readonly answer: string;
  readonly ticket?: readonly string[];
};

const gateResolveCommand = buildCommand<GateResolveFlags, [string], AppContext>({
  func(flags, gate) {
    const { approve = false, reject = false, answer, ticket: tickets = [] } = flags;
    return reported(this, 'gate resolve', () => runGateResolve(this.deps, { gate, approve, reject, answer }, tickets, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      approve: { kind: 'boolean', brief: 'The PO said yes', optional: true, withNegated: false },
      reject: { kind: 'boolean', brief: 'The PO said no', optional: true, withNegated: false },
      answer: { kind: 'parsed', parse: String, brief: "The PO's answer, in short" },
      ticket: {
        kind: 'parsed',
        parse: String,
        brief: 'gate1 --approve: a ticket file of the plan and the tickets it waits for, e.g. tickets/02-ui.md:01; refused when the file is missing',
        placeholder: 'path[:blocked-by,...]',
        optional: true,
        variadic: true,
      },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'gate1 or gate2', parse: String, placeholder: 'gate' }] },
  },
  docs: { brief: "Record the PO's answer to an open gate; approving gate1 records its tickets" },
});

type DispatchFlags = CommandFlags & {
  readonly ticket: string;
  readonly catalog?: string;
  readonly tier?: string;
  readonly fresh?: boolean;
  readonly note?: string;
};

const dispatchCommand = buildCommand<DispatchFlags, [string], AppContext>({
  func(flags, role) {
    const { ticket, catalog, tier, fresh, note } = flags;
    return reported(this, 'dispatch', () => runCommand(this.deps, dispatch, { role, ticket, catalog, tier, fresh, note }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      ticket: { kind: 'parsed', parse: String, brief: 'Ticket number in the plan, e.g. 01', placeholder: 'NN' },
      catalog: { kind: 'parsed', parse: String, brief: 'Catalog alias to launch on, whatever its tier', optional: true },
      tier: { kind: 'parsed', parse: String, brief: "fast, work or top (default: the role's tier)", optional: true },
      note: { kind: 'parsed', parse: String, brief: 'What you decided since gate1: a finding overruled, a missing fact', optional: true },
      fresh: { kind: 'boolean', brief: 'A new worker, not the session of the last one in this role', optional: true, withNegated: false },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'A role of .team/config.yaml, e.g. builder', parse: String, placeholder: 'role' }] },
  },
  docs: {
    brief: "Start a worker on a ticket's next step, in the ticket's worktree",
    fullDescription:
      "Start a worker on a ticket's next step. A ticket's first dispatch goes on in a worktree whose tickets all passed and merged, " +
      'with nothing uncommitted and no Task out, moved forward to the feature branch; with none free it creates a worktree from the feature branch. ' +
      'Later dispatches of the ticket use the same worktree. When the last worker in this role there has finished and ran on the alias picked now, ' +
      "the step goes to that worker's own session (reopened if Orca closed it), so a fix round, a rejected gate2 or the next ticket reaches " +
      'the worker that knows the work; --fresh starts a new worker instead. ' +
      '--note is recorded and goes word for word to this worker and to every later one on the ticket, the reviewer too; it wins over a review, and a later note over an earlier one. ' +
      'Denied while a worker has a Task in that worktree (one-task-per-ticket), or while as many Tasks are out as flow.max_concurrent_agents (max-concurrent-agents). ' +
      'Each is overridden on its own with --override <id> --because <why>.',
  },
});

const submitCommand = buildCommand<SubmitFlags, [], AppContext>({
  func(flags) {
    return reported(this, 'submit', () => runSubmit(this.deps, flags));
  },
  parameters: {
    flags: {
      ...featureFlag,
      ticket: { kind: 'parsed', parse: String, brief: 'Ticket number of your Task, e.g. 01', placeholder: 'NN' },
      role: { kind: 'parsed', parse: String, brief: 'Your role in the Task' },
      round: { kind: 'parsed', parse: Number, brief: 'The round of your Task', placeholder: 'n' },
      attempt: { kind: 'parsed', parse: Number, brief: 'The attempt of your Task, as its submit command gives it', placeholder: 'n' },
      verdict: { kind: 'parsed', parse: String, brief: 'One of the verdicts your Task lists' },
      report: { kind: 'parsed', parse: String, brief: 'Your report file', placeholder: 'path' },
      commit: { kind: 'parsed', parse: String, brief: 'Your last commit, or the one you reviewed', placeholder: 'sha', optional: true },
    },
  },
  docs: { brief: 'For a worker: hand in your Task and wake the Orchestrator. Again with the same flags: only wakes it again' },
});

const integrateCommand = buildCommand<CommandFlags & { readonly ticket: string }, [], AppContext>({
  func(flags) {
    return reported(this, 'integrate', () => runCommand(this.deps, integrate, { ticket: flags.ticket }, options(flags)));
  },
  parameters: {
    flags: { ...commandFlags, ticket: { kind: 'parsed', parse: String, brief: 'A passed ticket, e.g. 01', placeholder: 'NN' } },
  },
  docs: {
    brief: "Merge a passed ticket's branch into the feature branch, without a checkout",
    fullDescription:
      'Merge the commit a ticket passed at into the feature branch, without a checkout. Every command that records does this itself; run it when team next lists it, ' +
      'also after the branch was moved back past the merge. Refused on a conflict (dispatch the builder), when Git cannot compare the two, ' +
      'or while the feature branch is checked out somewhere.',
  },
});

const closeCommand = buildCommand<CommandFlags & { readonly 'remove-worktree'?: boolean }, [], AppContext>({
  func(flags) {
    return reported(this, 'close', () => runCommand(this.deps, close, { removeWorktree: flags['remove-worktree'] ?? false }, options(flags)));
  },
  parameters: {
    flags: {
      ...commandFlags,
      'remove-worktree': {
        kind: 'boolean',
        brief: 'Then remove the ticket worktrees, with their untracked .team/ reports; refused over other uncommitted changes',
        optional: true,
        withNegated: false,
      },
    },
  },
  docs: {
    brief: 'Close the Run once every passed ticket is in the feature branch; never merges into the base branch',
    fullDescription:
      'Close the Run; never merges into the base branch. A closed Run takes no write but retro add, tracker done and tracker link. Denied before gate2 is approved (close-before-gate2), while a Task is dispatched (worker-running), ' +
      'and while a passed ticket is not in the feature branch or its worktree has commits that are not there (ticket-not-integrated). ' +
      'Warns while tracker ops are pending (tracker-pending): they stay pending after close. ' +
      '--remove-worktree is refused from inside a ticket worktree or over uncommitted changes.',
  },
});

type InitFlags = { readonly objective: string; readonly branch?: string; readonly base?: string };

const initCommand = buildCommand<InitFlags, [string], AppContext>({
  func({ objective, branch, base }, feature) {
    return reported(this, 'init', () => runCommand(this.deps, init, { feature, objective, branch, base }, { feature }));
  },
  parameters: {
    flags: {
      objective: {
        kind: 'parsed',
        parse: String,
        brief: 'Short title of what the feature delivers, one line, at most 72 characters; Orca shows it as the Run title',
      },
      branch: { kind: 'parsed', parse: String, brief: 'Feature branch (default: feat/<feature>); reused when it exists', optional: true },
      base: {
        kind: 'parsed',
        parse: String,
        brief:
          'Where a new feature branch starts: a branch, or an exact start such as origin/main or a commit (default: branches.base of the config, else main)',
        optional: true,
      },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'Feature slug, e.g. csv-export', parse: String, placeholder: 'feature' }] },
  },
  docs: {
    brief: 'Start a feature: its branch and Orca Run. Again: no change',
    fullDescription:
      'Start a feature: its branch and Orca Run. Again: no change. A new feature branch starts from the base branch as origin has it now, ' +
      'or from the local one when that is ahead or origin lacks it. Refused when origin cannot be reached or the two have diverged: ' +
      'then --base names the exact start.',
  },
});

const app = buildApplication(
  buildRouteMap({
    routes: {
      init: initCommand,
      dispatch: dispatchCommand,
      submit: submitCommand,
      integrate: integrateCommand,
      close: closeCommand,
      status: statusCommand,
      next: nextCommand,
      log: logCommand,
      retro: buildRouteMap({ routes: { add: retroAddCommand, list: retroListCommand }, docs: { brief: 'Retro findings' } }),
      // `team inbox` alone lists.
      inbox: buildRouteMap({
        routes: { list: inboxListCommand, triage: inboxTriageCommand },
        defaultCommand: 'list',
        docs: { brief: 'Feedback for the team repo' },
      }),
      tracker: buildRouteMap({
        routes: { pending: trackerPendingCommand, done: trackerDoneCommand, link: trackerLinkCommand },
        docs: { brief: 'Jizen writes the Run owes' },
      }),
      gate: buildRouteMap({ routes: { open: gateOpenCommand, resolve: gateResolveCommand }, docs: { brief: 'PO gates' } }),
    },
    docs: { brief: 'team: run a dev team Run through Orca' },
  }),
  { name: 'team' },
);

export async function runApp(deps: Deps, argv: readonly string[]): Promise<void> {
  // Stricli writes to stderr only what its parser rejects; commands write through `deps.io`.
  let name = 'unknown';
  let diagnostics = '';
  // Before parsing, so that a rejected command line is timed with the work that rejected it.
  const since = performance.now();
  // The parser is given `deps.io.env`, so each stream reads its colour depth from the process's own environment.
  const stdout = { write: deps.io.out, ...(deps.io.outColorDepth && { getColorDepth: deps.io.outColorDepth }) };
  const stderr = {
    write: (text: string) => {
      diagnostics += text;
      deps.io.err(text);
    },
    ...(deps.io.errColorDepth && { getColorDepth: deps.io.errColorDepth }),
  };
  const caller: StricliProcess = { stdout, stderr, ...(deps.io.env && { env: deps.io.env }) };
  const inner = instrumented(deps);
  await run(app, argv, {
    process: caller,
    forCommand: ({ prefix }) => {
      name = prefix.slice(1).join(' ');
      return { process: caller, deps: inner };
    },
  });
  process.exitCode = caller.exitCode ?? 0;
  if (diagnostics) {
    await rejected(inner, { name, diagnostics, code: Number(process.exitCode), since });
  }
  await catchUp(inner);
}
