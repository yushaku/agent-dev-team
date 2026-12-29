// `team`: the composition root. The one file that picks real adapters for the ports.
import { configFile } from './adapters/config-file.ts';
import { featureFromEnv, orcaBin, skillsDir, teamBin, teamHome } from './adapters/env.ts';
import { isDirectory, isFile } from './adapters/files.ts';
import { gitCli } from './adapters/git-cli.ts';
import { noTracker, scriptHooks } from './adapters/integrations.ts';
import { orcaCli } from './adapters/orca-cli.ts';
import { openSqliteStore } from './adapters/sqlite-store.ts';
import { noopTelemetry } from './adapters/telemetry-noop.ts';
import { runApp } from './shell/app.ts';
import type { Deps } from './shell/deps.ts';

const deps: Deps = {
  cwd: process.cwd(),
  featureFromEnv: featureFromEnv(),
  teamBin: teamBin(),
  skillsDir: skillsDir(),
  teamHome: teamHome(),
  git: gitCli,
  orca: orcaCli(orcaBin()),
  config: configFile,
  telemetry: noopTelemetry,
  tracker: noTracker,
  hooks: scriptHooks,
  openStore: openSqliteStore,
  isFile,
  isDirectory,
  io: { out: (text) => process.stdout.write(text), err: (text) => process.stderr.write(text) },
};

try {
  await runApp(deps, process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${(error as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await deps.telemetry.flush();
}
