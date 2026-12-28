// `team`: routes argv to the Stricli application or to bin/team-legacy.
import { isPorted, refuseToggleValues, runApp } from './commands/app.ts';
import { legacy, legacyHelp, runLegacy } from './commands/legacy.ts';

const helpWords = new Set(['help', '--help', '-h']);

async function main([name = 'help', ...args]: string[]) {
  refuseToggleValues('team', [name]);
  refuseToggleValues(name, args);
  if (helpWords.has(name)) {
    await runApp(['--help']);
    return;
  }
  if (isPorted(name)) {
    await runApp([name, ...args]);
  } else if (!legacy.some((c) => c.name === name)) {
    process.stderr.write(`team: unknown command ${name}\n`);
    await runApp(['--help'], process.stderr);
    process.exitCode = 2;
  } else if (args[0] === '--help' || args[0] === '-h') {
    process.stdout.write(legacyHelp(name));
  } else {
    runLegacy([name, ...args]);
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${(error as Error).message}\n`);
  process.exitCode = 1;
}
