// The Stricli application: the ported commands, plus a help-only entry for each command still in bin/team-legacy.
import {
  AliasNotFoundError,
  type ApplicationContext,
  buildApplication,
  buildCommand,
  buildRouteMap,
  FlagNotFoundError,
  run,
  text_en,
  UnexpectedFlagError,
  UnexpectedPositionalError,
  UnsatisfiedFlagError,
  UnsatisfiedPositionalError,
} from '@stricli/core';
import { Refusal } from '../config/refusal.ts';
import { hasState } from '../state/store.ts';
import { agents } from './agents.spec.ts';
import { boardMissing } from './board.rules.ts';
import { board } from './board.spec.ts';
import type { Context } from './context.ts';
import { dispatchMissing } from './dispatch.rules.ts';
import { dispatch } from './dispatch.spec.ts';
import { findingMissing } from './finding.rules.ts';
import { finding, findingActions } from './finding.spec.ts';
import { gateMissing, gateNameRule } from './gate.rules.ts';
import { gate, gateActions } from './gate.spec.ts';
import { fix } from './fix.spec.ts';
import { initMissing } from './init.rules.ts';
import { init } from './init.spec.ts';
import { legacy } from './legacy.ts';
import { rereview } from './rereview.spec.ts';
import { reviewMissing } from './review.rules.ts';
import { review } from './review.spec.ts';
import { specMissing } from './spec.rules.ts';
import { spec } from './spec.spec.ts';
import { submitMissing } from './submit.rules.ts';
import { submit } from './submit.spec.ts';
import { startMissing } from './start.rules.ts';
import { start } from './start.spec.ts';
import { taskMissing } from './task.rules.ts';
import { task } from './task.spec.ts';

/** By action ('' for a command without actions), then by the flag or positional that is missing. */
type Missing = Partial<Record<string, Partial<Record<string, string>>>>;
type Ported = {
  route: ReturnType<typeof buildCommand<Context>> | typeof gate;
  missing: Missing;
  /** A route map's actions. */
  actions?: object;
  /** Whether `[feature]` may come first. */
  feature: boolean;
  /** Flags that take no value. */
  toggles?: string[];
};

const command = (route: unknown, missing: Partial<Record<string, string>>, more: Partial<Ported> = {}): Ported => ({
  route: route as Ported['route'],
  missing: { '': missing },
  feature: true,
  ...more,
});
const ported: Partial<Record<string, Ported>> = {
  init: command(init, initMissing, { feature: false, toggles: ['--here'] }),
  spec: command(spec, specMissing),
  task: command(task, taskMissing),
  dispatch: command(dispatch, dispatchMissing),
  start: command(start, startMissing),
  review: command(review, reviewMissing),
  fix: command(fix, {}),
  rereview: command(rereview, {}),
  board: command(board, boardMissing),
  submit: command(submit, submitMissing, { feature: false, toggles: ['--check'] }),
  gate: { route: gate, actions: gateActions, missing: gateMissing, feature: true },
  finding: { route: finding, actions: findingActions, missing: findingMissing, feature: true },
  agents: command(agents, {}, { feature: false, toggles: ['--json', '--check'] }),
};

export const isPorted = (name: string) => Object.hasOwn(ported, name);

/** Listed by `team --help` only: main.ts hands a legacy command to its script before Stricli sees it. */
const listed = (brief: string) =>
  buildCommand({
    func: () => {
      /* never routed to */
    },
    parameters: {},
    docs: { brief },
  });

const root = buildRouteMap({
  routes: {
    ...Object.fromEntries(legacy.map((c) => [c.name, listed(c.summary)])),
    ...Object.fromEntries(Object.entries(ported).flatMap(([name, c]) => (c ? [[name, c.route]] : []))),
  },
  docs: {
    brief: 'worktrees, Tasks, workers, reports and gates of a team Run',
    fullDescription: [
      'Usage: team <command> [feature] [args]',
      '',
      '[feature] may be omitted after init: team picks $TEAM_FEATURE, else the feature whose workspace',
      'is the current checkout, else the only feature in .team/.',
      '',
      'team <command> --help: flags and refusals of a command.',
      'Call it as `team ...` or by path, never through a shell variable: the dashboard links the',
      'session to the Run from the command line plus the JSON marker team prints on stderr.',
      'Env: TEAM_FEATURE, TEAM_ORCA_BIN (orca), TEAM_ORCA_ENV (local), AGENT_SKILLS_DIR.',
    ].join('\n'),
  },
});

function scanMessage(label: string, args: string[], error: unknown) {
  const [name = '', action = ''] = label.split(' ');
  const missing = (param: string) => ported[name]?.missing[action]?.[param];
  if (error instanceof FlagNotFoundError) {
    return `${label}: unknown ${args.find((a) => a === `--${error.input}` || a.startsWith(`--${error.input}=`)) ?? error.input}`;
  }
  if (error instanceof AliasNotFoundError) {
    // No command has short flags, so this may be a NAME starting with "-".
    const named = (missing('NAME') ?? missing('NAME|gate-id')) !== undefined;
    return `${label}: unknown -${error.input}${named ? `; ${gateNameRule}` : ''}`;
  }
  if (error instanceof UnexpectedPositionalError) {
    return `${label}: unknown ${error.input}`;
  }
  if (error instanceof UnsatisfiedFlagError) {
    const flag = `--${error.externalFlagName}`;
    const given = args.some((a) => a === flag || a.startsWith(`${flag}=`));
    return `${label}: ${(given ? undefined : missing(error.externalFlagName)) ?? `${flag} needs a value`}`;
  }
  if (error instanceof UnsatisfiedPositionalError) {
    return `${label}: ${missing(error.placeholder) ?? `${error.placeholder} required`}`;
  }
  if (error instanceof UnexpectedFlagError) {
    return `${label}: --${error.externalFlagName} given twice`;
  }
  return `${label}: ${(error as Error).message}`;
}

/** Stricli's messages in team's `team: <command>: <reason>` form. */
function application(label: string, args: string[]) {
  const failed = (error: unknown) => `team: ${(error as Error).message}`;
  const text = {
    ...text_en,
    exceptionWhileParsingArguments: (error: unknown) => `team: ${scanMessage(label, args, error)}`,
    exceptionWhileLoadingCommandFunction: failed,
    exceptionWhileRunningCommand: failed,
  };
  return buildApplication(root, {
    name: 'team',
    documentation: { disableAnsiColor: true },
    localization: { loadText: () => text },
    determineExitCode: () => 1,
  });
}

const helpFlags = new Set(['--help', '-h', '--helpAll', '-H']);
/** Toggles of the legacy commands, so `--help=` after one is still seen as a flag. */
const legacyToggles = ['--json', '--check', '--merge', '--remove-worktree', '--delete-branch', '--here'];

/** Flags of the legacy commands that take a value. */
const legacyValues = new Set(
  ['at', 'base', 'branch', 'catalog', 'from', 'goal', 'last', 'material', 'reason', 'remote', 'role', 'scope', 'summary', 'unreviewed'].map(
    (flag) => `--${flag}`,
  ),
);

const togglesOf = (name: string) => {
  const own = ported[name]?.toggles ?? [];
  const old = isPorted(name) ? [] : [...legacyToggles, ...(name === 'verify' ? ['--reuse'] : [])];
  return new Set([...helpFlags, ...own, ...old]);
};

/**
 * Stricli reads `--help=` as a request for help, and a value given to any flag that takes none would be read
 * one way or another: refuse it. A value of another flag (`--answer --help=x`) is not one.
 */
export function refuseToggleValues(name: string, args: string[]) {
  const toggles = togglesOf(name);
  const valued = isPorted(name) ? (arg: string) => /^--[a-z-]{2,}$/i.test(arg) && !toggles.has(arg) : (arg: string) => legacyValues.has(arg);
  let awaiting = false;
  for (const arg of args) {
    const [, flag] = /^(--?[a-z-]+)=/i.exec(arg) ?? [];
    if (!awaiting && flag && toggles.has(flag)) {
      throw new Refusal(`${name}: ${flag} takes no value`);
    }
    awaiting = !awaiting && valued(arg);
  }
}

/**
 * Stricli reads two forms of a flag's value wrongly: one that looks like a flag (`--answer -h`, joined to
 * `--answer=-h`), and an empty or multi-line one attached with `=` (split off the flag).
 */
function normalize(args: string[], toggles: Set<string>) {
  const out: string[] = [];
  let awaiting = false;
  for (const arg of args) {
    const [, flag, value = ''] = /^(--[a-z-]{2,})=(.*)$/is.exec(arg) ?? [];
    if (awaiting && arg.startsWith('-') && !arg.includes('\n')) {
      out.push(`${out.pop() ?? ''}=${arg}`);
      awaiting = false;
    } else if (!awaiting && flag && (value === '' || value.includes('\n'))) {
      out.push(flag, value);
    } else {
      out.push(arg);
      awaiting = !awaiting && /^--[a-z-]{2,}$/i.test(arg) && !toggles.has(arg);
    }
  }
  return out;
}

function isFeature(name: string) {
  try {
    return hasState(name);
  } catch {
    return false; // outside a repository; --help must still work
  }
}

/** `[feature]` comes first, which Stricli cannot express: take it out, then check a route map's action. */
function route(name: string, args: string[]) {
  const { actions, feature: takesFeature } = ported[name] ?? { feature: false };
  const toggles = togglesOf(name);
  const [first = ''] = args;
  const help = normalize(args, toggles).some((a) => helpFlags.has(a));
  const candidate = takesFeature && first !== '' && !first.startsWith('-');
  const feature = candidate && isFeature(first) ? first : undefined;
  // For --help, a feature team does not know is skipped too: help never depends on the repository.
  const skip = feature !== undefined || (help && candidate && actions !== undefined && !Object.hasOwn(actions, first));
  const rest = normalize(skip ? args.slice(1) : args, toggles);
  const action = rest.at(0);
  if (actions && !help && !Object.hasOwn(actions, action ?? '')) {
    const names = Object.keys(actions).join('|');
    throw new Refusal(action === undefined ? `${name}: ${names} required` : `${name}: unknown ${action} (${names})`);
  }
  return { feature, inputs: [name, ...rest], label: actions ? `${name} ${action ?? ''}` : name };
}

/** Runs a ported command, or prints `team --help` when `argv` asks for it. */
export async function runApp([name = '', ...args]: string[], stdout: NodeJS.WritableStream = process.stdout) {
  const { feature, inputs, label } = isPorted(name) ? route(name, args) : { feature: undefined, inputs: [name], label: name };
  const app = application(label, inputs);
  const streams: ApplicationContext['process'] = { stdout, stderr: process.stderr };
  const context: ApplicationContext & Context = { process: streams, feature };
  await run(app, inputs, context);
  const code = Number(streams.exitCode);
  // Stricli's own failures are negative; team's contract is 1. A command may have set its own.
  process.exitCode = code < 0 ? 1 : code || process.exitCode;
}
