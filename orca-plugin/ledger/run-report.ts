import { env as processEnv } from './config.ts';
import { format } from 'node:util';
// Prints a Run's report Markdown (what GET /api/agent/run returned) by reading the ledger directly, so no port is needed.
// Usage: node run-report.ts <run-id> [--days N]   (N 1..90, default 7 like /api/agent/run; ledger home: AGENT_LEDGER_HOME or ~/.agents/ledger)
// Exit codes: 0 report printed, 1 unknown Run id, 2 usage error, 3 ledger missing or unreadable.
// The ledger opens read-only and never takes the ingest lock, so it works while Orca's plugin worker is ingesting.
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { build } from './dashboard.ts';
import { markdown, runDetail } from './insights.ts';

function fail(code: number, message: string): never {
  process.stderr.write(format(message) + '\n');
  process.exit(code);
}

export function report(home: string, id: string, days = 90, now?: number): string | undefined {
  const main = join(home, 'ledger.sqlite');
  if (!existsSync(main)) {
    throw new Error('no ledger at ' + main);
  }
  const db = new DatabaseSync(main, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=30000');
    if (existsSync(join(home, 'archive.sqlite'))) {
      db.prepare('ATTACH ? AS archive').run(join(home, 'archive.sqlite'));
    }
    const result = runDetail(build({ db }, days, now), id);
    return result ? markdown(result) : undefined;
  } finally {
    db.close();
  }
}

// import.meta.main needs Node 24.2; compare the script path instead so every Node 24.x runs the command.
const entry = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (entry === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  let days = 7,
    now: number | undefined;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--days') {
      days = Number(args[++i]);
    } else if (args[i] === '--now') {
      now = Number(args[++i]);
    } // test hook: the clock the window counts from, in epoch seconds
    else {
      rest.push(args[i]);
    }
  }
  if (rest.length !== 1 || !rest[0] || !Number.isInteger(days) || days < 1 || days > 90) {
    fail(2, 'usage: run-report.ts <run-id> [--days 1..90]');
  }
  const home = processEnv.AGENT_LEDGER_HOME || join(homedir(), '.agents/ledger');
  let out: string | undefined;
  try {
    out = report(home, rest[0], days, now);
  } catch (error) {
    fail(3, 'ledger unreadable: ' + (error as Error).message.split('\n')[0]);
  }
  if (out === undefined) {
    fail(1, 'unknown run id: ' + JSON.stringify(rest[0]).slice(1, -1));
  } // escaped, so the message stays one line;
  process.stdout.write(out); // the Markdown already ends with a newline, as the HTTP body did
}
