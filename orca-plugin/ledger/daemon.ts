import { env as processEnv } from './config.ts';
import { format } from 'node:util';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { once, start, stop } from './ingest.ts';
export { cycle } from './cycle.ts';

if (import.meta.main) {
  process.umask(0o077);
  const home = processEnv.AGENT_LEDGER_HOME || join(homedir(), '.agents/ledger');
  if (process.argv.includes('--once')) {
    const result = await once({ home, host: 'launchd-once' });
    if ('by' in result) {
      process.stderr.write(format(`ledger ingest is held by ${String(result.by)}; not running`) + '\n');
      process.exitCode = 75;
    } else {
      process.stdout.write(format(JSON.stringify({ wall_ms: result.timings })) + '\n');
      for (const message of result.errors) {
        process.stderr.write(format(message) + '\n');
      }
      if (result.errors.length) {
        process.exitCode = 1;
      }
    }
  } else {
    start({
      home,
      host: 'launchd',
      onPass: (pass) => {
        for (const message of pass.errors) {
          process.stderr.write(format(message) + '\n');
        }
      },
      onState: (s) => {
        if (s.lock === 'waiting' && s.lockedBy) {
          process.stderr.write(format(`waiting: ingest is held by ${s.lockedBy}`) + '\n');
        }
      },
    });
    let quitting: Promise<void> | undefined;
    const quit = () => {
      quitting ??= stop().then(() => process.exit(0));
    }; // a second signal waits for the same drain
    process.on('SIGTERM', quit);
    process.on('SIGINT', quit);
    // Keeps the process alive between passes.
    setInterval(() => {}, 1 << 30);
  }
}
