// What the argument parser prints itself: coloured by the stream it goes to.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const main = join(import.meta.dirname, '..', 'main.ts');
/** Makes the piped stdout answer as a terminal would; stderr stays redirected. */
const terminal =
  "data:text/javascript,import tty from 'node:tty';process.stdout.isTTY=true;process.stdout.getColorDepth=tty.WriteStream.prototype.getColorDepth";
const colourless = ['NO_COLOR', 'FORCE_COLOR', 'NODE_DISABLE_COLORS', 'STRICLI_NO_COLOR', 'TMUX', 'CI'].flatMap((name) => ['-u', name]);
const ansi = `${String.fromCodePoint(27)}[`;

const onTerminal = (args: readonly string[], ...env: string[]) =>
  spawnSync('env', [...colourless, 'TERM=xterm-256color', 'TEAM_TELEMETRY=off', ...env, process.execPath, '--import', terminal, main, ...args], {
    encoding: 'utf8',
  });

void test('help on a terminal is coloured, unless STRICLI_NO_COLOR is set', () => {
  assert.ok(onTerminal(['submit', '--help']).stdout.includes(ansi));
  const off = onTerminal(['submit', '--help'], 'STRICLI_NO_COLOR=1');
  assert.match(off.stdout, /--verdict/);
  assert.ok(!off.stdout.includes(ansi));
});

void test('a redirected diagnostic stays plain while stdout is a terminal', () => {
  const { stderr, status } = onTerminal(['submit', '--ticket', '02']);
  assert.equal(status, 252);
  assert.match(stderr, /--role/);
  assert.ok(!stderr.includes(ansi));
});
