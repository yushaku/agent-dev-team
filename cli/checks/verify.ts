// commands.verify, logged with the result per command. A log counts for the command list it ran, at the commit
// in its name: submit and accept ask for a green one.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { env, userHome } from '../config/env.ts';
import type { Project } from '../config/project.ts';
import { lock } from '../state/lock.ts';
import { dirtyOf, headOf, shortOf } from '../state/repo.ts';

const FOREVER_MS = 2 ** 31 - 1;
const OK = '# ok: ';
const print = (line: string) => process.stdout.write(line + '\n');

const commandsLine = (project: Project) => `# commands: ${String(crc32(project.verify.join('\n')))}`;

export const verifyLog = (dir: string, workspace: string) => join(dir, 'logs', `verify-${shortOf(workspace, 'HEAD')}.log`);

/** Whether `log` is a green run of the commands.verify list of the config as it is now. */
export function isGreen(log: string, project: Project) {
  const last = existsSync(log) ? readFileSync(log, 'utf8').trimEnd().split('\n').slice(-2) : [];
  return last[0] === commandsLine(project) && last[1] === '# result: ok';
}

function writable(dir: string) {
  const probe = join(dir, `.team-w.${String(process.pid)}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(probe, '');
    rmSync(probe);
    return true;
  } catch {
    return false;
  }
}

/** The environment of the commands; a sandboxed worker gets EPERM on ~/.npm, so npm gets a cache it can write. */
function commandEnv(dir: string) {
  if (env.npm_config_cache) {
    return env;
  }
  const asked = spawnSync('npm', ['config', 'get', 'cache'], { cwd: dir, encoding: 'utf8' });
  const named = asked.status === 0 ? asked.stdout.trim() : '';
  if (writable(named && named !== 'undefined' ? named : join(userHome(), '.npm'))) {
    return env;
  }
  const cache = join(tmpdir(), 'team-npm-cache');
  mkdirSync(cache, { recursive: true });
  print(`verify: default npm cache not writable, using ${cache}`);
  return { ...env, npm_config_cache: cache };
}

/** Runs one command with its output appended to `file`; resolves to whether it passed. */
function start(command: string, cwd: string, file: string, environment: NodeJS.ProcessEnv) {
  return new Promise<boolean>((resolve) => {
    const out = openSync(file, 'a');
    const child = spawn('sh', ['-c', command], { cwd, env: environment, stdio: ['ignore', out, out] });
    closeSync(out);
    child.on('error', (error) => {
      appendFileSync(file, `${error.message}\n`);
      resolve(false);
    });
    child.on('close', (code) => {
      resolve(code === 0);
    });
  });
}

/** Each command with its result, in config order. In parallel, each writes a file of its own, so the log keeps its output whole. */
async function* results({ verify, parallel }: Project, cwd: string, log: string, temp: string) {
  const environment = commandEnv(cwd);
  const own = (i: number) => join(temp, String(i));
  const started = parallel ? verify.map((command, i) => start(command, cwd, own(i), environment)) : [];
  for (const [i, command] of verify.entries()) {
    appendFileSync(log, `$ ${command}\n`);
    const running = started.at(i)?.then((ok) => {
      appendFileSync(log, readFileSync(own(i)));
      return ok;
    });
    yield (running ?? start(command, cwd, log, environment)).then((ok) => ({ command, ok }));
  }
}

/** With `serial: true`, one verify at a time across the workers of this repo. */
function turn(project: Project) {
  if (project.serial !== 'true') {
    return;
  }
  const file = join(dirname(project.file), 'verify.lock.db');
  try {
    return lock(file, 0);
  } catch {
    process.stderr.write('team: waiting for another verify (serial: true)\n');
    return lock(file, FOREVER_MS);
  }
}

/** Runs commands.verify in `cwd`, all output to `log`, one line per command on stdout. Returns whether all passed. */
export async function runVerify(project: Project, cwd: string, log: string) {
  const held = turn(project);
  const temp = mkdtempSync(join(tmpdir(), 'team-verify-'));
  let passed = true;
  try {
    mkdirSync(dirname(log), { recursive: true });
    writeFileSync(log, '');
    for await (const { command, ok } of results(project, cwd, log, temp)) {
      print(ok ? `verify ok: ${command}` : `verify FAILED: ${command} (log ${log})`);
      appendFileSync(log, `${ok ? OK : '# FAILED: '}${command}\n`);
      passed &&= ok;
    }
    if (project.verify.length === 0) {
      print('verify: commands.verify is empty; nothing run');
    }
    appendFileSync(log, `${commandsLine(project)}\n# result: ${passed ? 'ok' : 'failed'}\n`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
    held?.close();
  }
  return passed;
}

/** `team verify`: a run on uncommitted changes gets a log of its own, which counts for nothing. */
export async function verifyAtHead(project: Project, dir: string, workspace: string, reuse: boolean) {
  const head = headOf(workspace);
  const log = verifyLog(dir, workspace);
  const dirty = dirtyOf(workspace).join(',');
  if (dirty) {
    process.stderr.write(`team: uncommitted changes (${dirty}): this run does not count for team submit\n`);
    const own = log.replace(/\.log$/, '-dirty.log');
    print(`verify at ${head} (uncommitted: ${dirty}), log ${own}`);
    return runVerify(project, workspace, own);
  }
  if (reuse && isGreen(log, project)) {
    print(`verify at ${head} (clean), reused ${log}`);
    for (const line of readFileSync(log, 'utf8').split('\n')) {
      if (line.startsWith(OK)) {
        print(`verify ok (reused): ${line.slice(OK.length)}`);
      }
    }
    return true;
  }
  print(`verify at ${head} (clean), log ${log}`);
  return runVerify(project, workspace, log);
}
