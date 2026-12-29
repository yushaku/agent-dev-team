import { homedir } from 'node:os';
import { join } from 'node:path';

/** `$AGENT_TELEMETRY_HOME/telemetry.db`, by default under `~/.agents/telemetry`. */
export const telemetryDbPath = (env: Record<string, string | undefined>): string =>
  join(env['AGENT_TELEMETRY_HOME'] || join(env['HOME'] || homedir(), '.agents', 'telemetry'), 'telemetry.db');

/** The agent history ledger (packages/orca-plugin/ledger): `$AGENT_LEDGER_HOME`, by default `~/.agents/ledger`. */
export const ledgerHomePath = (env: Record<string, string | undefined>): string =>
  env['AGENT_LEDGER_HOME'] || join(env['HOME'] || homedir(), '.agents', 'ledger');
