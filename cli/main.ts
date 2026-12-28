// `team`: routes argv to the Stricli application.
import { isCommand, refuseToggleValues, runApp } from './commands/app.ts';

const helpWords = new Set(['help', '--help', '-h']);

async function main([name = 'help', ...args]: string[]) {
  refuseToggleValues('team', [name]);
  refuseToggleValues(name, args);
  if (helpWords.has(name)) {
    await runApp(['--help']);
  } else if (isCommand(name)) {
    await runApp([name, ...args]);
  } else {
    process.stderr.write(`team: unknown command ${name}\n`);
    await runApp(['--help'], process.stderr);
    process.exitCode = 2;
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${(error as Error).message}\n`);
  process.exitCode = 1;
}
