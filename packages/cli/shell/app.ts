// The command line: argv → a use case through the pipeline. Flags and help live here, logic does not.
import { buildApplication, buildCommand, buildRouteMap, type CommandContext, run } from '@stricli/core';
import { gateOpen } from '../usecases/gate-open.ts';
import { status } from '../usecases/status.ts';
import type { Deps } from './deps.ts';
import { runCommand, runQuery } from './pipeline.ts';

type AppContext = CommandContext & { readonly deps: Deps };

type CommonFlags = { readonly feature?: string; readonly override?: readonly string[]; readonly because?: string };

const commonFlags = {
  feature: { kind: 'parsed', parse: String, brief: 'Feature (default: TEAM_FEATURE, then the branch topic)', optional: true },
  override: { kind: 'parsed', parse: String, brief: 'Policy id to go past, with --because', optional: true, variadic: true },
  because: { kind: 'parsed', parse: String, brief: 'Why the overrides are right; recorded for the retro', optional: true },
} as const;

function options(flags: CommonFlags) {
  const overrides = new Map((flags.override ?? []).map((id) => [id, flags.because ?? ''] as const));
  if (overrides.size > 0 && !flags.because) {
    throw new Error('--override needs --because "<why>"');
  }
  return { feature: flags.feature, overrides };
}

const statusCommand = buildCommand<CommonFlags & { readonly json?: boolean }, [], AppContext>({
  async func(flags) {
    const view = await runQuery(this.deps, 'status', status, options(flags));
    this.deps.io.out(flags.json ? `${JSON.stringify(view)}\n` : `${view.feature} (${view.runId}): ${view.stage}\nnext: ${view.next}\n`);
  },
  parameters: { flags: { ...commonFlags, json: { kind: 'boolean', brief: 'Print as JSON', optional: true } } },
  docs: { brief: 'Stage, gates, Tasks and the next command' },
});

const gateOpenCommand = buildCommand<CommonFlags & { readonly material: string }, [string], AppContext>({
  async func(flags, gate) {
    process.exitCode = await runCommand(this.deps, gateOpen, { gate, material: flags.material }, options(flags));
  },
  parameters: {
    flags: { ...commonFlags, material: { kind: 'parsed', parse: String, brief: 'What the PO decides on' } },
    positional: { kind: 'tuple', parameters: [{ brief: 'gate1 or gate2', parse: String, placeholder: 'gate' }] },
  },
  docs: { brief: 'Open a PO gate' },
});

const app = buildApplication(
  buildRouteMap({
    routes: {
      status: statusCommand,
      gate: buildRouteMap({ routes: { open: gateOpenCommand }, docs: { brief: 'PO gates' } }),
    },
    docs: { brief: 'team: run a dev team Run through Orca' },
  }),
  { name: 'team' },
);

export async function runApp(deps: Deps, argv: readonly string[]): Promise<void> {
  await run(app, argv, { process, deps });
}
