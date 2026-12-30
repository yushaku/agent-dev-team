import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openLedger(): DatabaseSync | null {
  const path = join(process.env['AGENT_LEDGER_HOME'] || join(homedir(), '.agents/ledger'), 'ledger.sqlite');
  return existsSync(path) ? new DatabaseSync(path, { readOnly: true, timeout: 3000 }) : null;
}
