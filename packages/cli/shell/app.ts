// The command line: argv → a use case through the pipeline. Flags and help live here, logic does not.
import { buildApplication, buildCommand, buildRouteMap, type CommandContext, run } from '@stricli/core';
import { gateOpen } from '../usecases/gate-open.ts';
import { init } from '../usecases/init.ts';
import { log, logLine } from '../usecases/log.ts';
import { status } from '../usecases/status.ts';
import type { Deps } from './deps.ts';
import { runCommand, runQuery } from './pipeline.ts';

type AppContext = CommandContext & { readonly deps: Deps };

type QueryFlags = { readonly feature?: string; readonly json?: boolean };
type CommandFlags = { readonly feature?: string; readonly override?: readonly string[]; readonly because?: string };

const featureFlag = {
  feature: { kind: 'parsed', parse: String, brief: 'Feature (default: TEAM_FEATURE, then the branch topic)', optional: true },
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

/** A failing Orca, git or store call ends the command with one line, not a stack trace. */
async function reported(context: AppContext, work: () => Promise<number | undefined>): Promise<void> {
  try {
    process.exitCode = (await work()) ?? 0;
  } catch (error) {
    context.deps.io.err(`team: ${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}

const statusCommand = buildCommand<QueryFlags, [], AppContext>({
  func(flags) {
    return reported(this, async () => {
      const view = await runQuery(this.deps, 'status', status, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(view)}\n` : `${view.feature} (${view.runId}): ${view.stage}\nnext: ${view.next}\n`);
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: 'Stage, gates, Tasks and the next command' },
});

const logCommand = buildCommand<QueryFlags, [], AppContext>({
  func(flags) {
    return reported(this, async () => {
      const events = await runQuery(this.deps, 'log', log, { feature: flags.feature });
      this.deps.io.out(flags.json ? `${JSON.stringify(events)}\n` : events.map((event) => `${logLine(event)}\n`).join(''));
      return 0;
    });
  },
  parameters: { flags: queryFlags },
  docs: { brief: 'Every event of the feature, oldest first' },
});

const gateOpenCommand = buildCommand<CommandFlags & { readonly material: string }, [string], AppContext>({
  func(flags, gate) {
    return reported(this, () => runCommand(this.deps, gateOpen, { gate, material: flags.material }, options(flags)));
  },
  parameters: {
    flags: { ...commandFlags, material: { kind: 'parsed', parse: String, brief: 'What the PO decides on' } },
    positional: { kind: 'tuple', parameters: [{ brief: 'gate1 or gate2', parse: String, placeholder: 'gate' }] },
  },
  docs: { brief: 'Open a PO gate' },
});

type InitFlags = { readonly objective: string; readonly branch?: string; readonly base?: string };

const initCommand = buildCommand<InitFlags, [string], AppContext>({
  func({ objective, branch, base }, feature) {
    return reported(this, () => runCommand(this.deps, init, { feature, objective, branch, base }, { feature }));
  },
  parameters: {
    flags: {
      objective: { kind: 'parsed', parse: String, brief: 'What the feature delivers; becomes the Orca Run objective' },
      branch: { kind: 'parsed', parse: String, brief: 'Feature branch (default: feat/<feature>); reused when it exists', optional: true },
      base: { kind: 'parsed', parse: String, brief: 'Branch a new feature branch starts from (default: main)', optional: true },
    },
    positional: { kind: 'tuple', parameters: [{ brief: 'Feature slug, e.g. csv-export', parse: String, placeholder: 'feature' }] },
  },
  docs: { brief: 'Start a feature: its branch and Orca Run. Again: no change' },
});

const app = buildApplication(
  buildRouteMap({
    routes: {
      init: initCommand,
      status: statusCommand,
      log: logCommand,
      gate: buildRouteMap({ routes: { open: gateOpenCommand }, docs: { brief: 'PO gates' } }),
    },
    docs: { brief: 'team: run a dev team Run through Orca' },
  }),
  { name: 'team' },
);

export async function runApp(deps: Deps, argv: readonly string[]): Promise<void> {
  await run(app, argv, { process, deps });
}
