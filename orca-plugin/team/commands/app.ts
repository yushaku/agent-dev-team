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
import type { Context } from './context.ts';
import { gateMissing, gateNameRule } from './gate.rules.ts';
import { gate, gateActions } from './gate.spec.ts';
import { legacy } from './legacy.ts';

type Missing = Partial<Record<string, Partial<Record<string, string>>>>;
const ported = { gate: { route: gate, actions: gateActions, missing: gateMissing as Missing } };

export const isPorted = (name: string): name is keyof typeof ported => Object.hasOwn(ported, name);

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
    ...Object.fromEntries(Object.entries(ported).map(([name, c]) => [name, c.route])),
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
  const missing = (param: string) => (isPorted(name) ? ported[name].missing[action]?.[param] : undefined);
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

/**
 * Every flag takes a value, and Stricli reads two forms of it wrongly: one that looks like a flag (`--answer -h`,
 * joined to `--answer=-h`), and an empty or multi-line one attached with `=` (split off the flag).
 */
function normalize(args: string[]) {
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
      awaiting = !awaiting && /^--[a-z-]{2,}$/i.test(arg) && !helpFlags.has(arg);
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

/** `[feature]` comes before the action, which Stricli cannot express: take it out, then check the action. */
function route(name: keyof typeof ported, args: string[]) {
  const { actions } = ported[name];
  const [first = ''] = args;
  const help = normalize(args).some((a) => helpFlags.has(a));
  const feature = first && !first.startsWith('-') && isFeature(first) ? first : undefined;
  // For --help, a feature team does not know is skipped too: help never depends on the repository.
  const skip = feature !== undefined || (help && first !== '' && !first.startsWith('-') && !Object.hasOwn(actions, first));
  const rest = normalize(skip ? args.slice(1) : args);
  const action = rest.at(0);
  if (!help && !Object.hasOwn(actions, action ?? '')) {
    const names = Object.keys(actions).join('|');
    throw new Refusal(action === undefined ? `${name}: ${names} required` : `${name}: unknown ${action} (${names})`);
  }
  return { feature, inputs: [name, ...rest] };
}

/** Runs a ported command, or prints `team --help` when `argv` asks for it. */
export async function runApp([name = '', ...args]: string[], stdout: NodeJS.WritableStream = process.stdout) {
  const { feature, inputs } = isPorted(name) ? route(name, args) : { feature: undefined, inputs: [name] };
  const app = application(`${name} ${inputs[1] ?? ''}`, inputs);
  const streams: ApplicationContext['process'] = { stdout, stderr: process.stderr };
  const context: ApplicationContext & Context = { process: streams, feature };
  await run(app, inputs, context);
  const code = Number(streams.exitCode);
  // Stricli's own failures are negative; team's contract is 1.
  process.exitCode = code < 0 ? 1 : code;
}
