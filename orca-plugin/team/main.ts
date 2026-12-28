// `team`: routes argv to a ported command or to bin/team-legacy.
import { wantsHelp } from './commands/args.ts';
import { commandHelp, helpList } from './commands/help.ts';
import { legacy, legacyHelp, runLegacy } from './commands/legacy.ts';
import { commands } from './commands/registry.ts';

function main([name = 'help', ...args]: string[]) {
  if (name === 'help' || name === '--help' || name === '-h') {
    process.stdout.write(helpList());
    return;
  }
  const command = commands.find((c) => c.name === name);
  if (command) {
    if (wantsHelp(args, command.forms)) {
      process.stdout.write(commandHelp(command));
    } else {
      command.run(args);
    }
  } else if (!legacy.some((c) => c.name === name)) {
    process.stderr.write(`team: unknown command ${name}\n${helpList()}`);
    process.exitCode = 2;
  } else if (args[0] === '--help' || args[0] === '-h') {
    process.stdout.write(legacyHelp(name));
  } else {
    runLegacy([name, ...args]);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${(error as Error).message}\n`);
  process.exitCode = 1;
}
