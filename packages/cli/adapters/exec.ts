import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Trimmed stdout; a failing command throws with its stderr. `input` goes to its stdin. */
export async function exec(bin: string, args: readonly string[], cwd?: string, input?: string): Promise<string> {
  const running = run(bin, args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (input !== undefined) {
    running.child.stdin?.on('error', () => {
      // The command exited before reading it all; its exit code says what went wrong.
    });
    running.child.stdin?.end(input);
  }
  const { stdout } = await running;
  return stdout.trim();
}
