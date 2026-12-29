// Orca loads a plugin from its own folder only and refuses imports that leave it, so the plugin carries a copy of
// packages/telemetry. `node scripts/sync-telemetry.mjs` rewrites the copy; `--check` fails when it is stale.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const source = join(import.meta.dirname, '../../telemetry/src');
const copy = join(import.meta.dirname, '../src/telemetry');
const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);
mkdirSync(copy, { recursive: true });
const stale = [...new Set([...readdirSync(source), ...readdirSync(copy)])].filter((name) => read(join(source, name)) !== read(join(copy, name)));

if (process.argv.includes('--check')) {
  if (stale.length) {
    process.stderr.write(`src/telemetry is stale (${stale.join(', ')}): run pnpm sync:telemetry\n`);
    process.exitCode = 1;
  }
} else {
  for (const name of stale) {
    if (existsSync(join(source, name))) {
      copyFileSync(join(source, name), join(copy, name));
    } else {
      rmSync(join(copy, name));
    }
  }
}
