import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Trimmed stdout; a failing command throws with its stderr. */
export async function exec(bin: string, args: readonly string[], cwd?: string): Promise<string> {
  const { stdout } = await run(bin, args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return stdout.trim();
}
