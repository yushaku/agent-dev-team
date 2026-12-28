// Help text rendered from the command declarations.
import { legacy } from './legacy.ts';
import { commands } from './registry.ts';
import type { Command, Form } from './types.ts';

const words = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' ');

function formArgs(form: Form) {
  return words(form.action, form.args);
}

export function helpList() {
  const ported = commands.map((c) => ({
    name: c.name,
    args: words('[feature]', `<${c.forms.map((f) => f.action).join('|')}>`),
    summary: c.summary,
  }));
  return [
    'Usage: team <command> [feature] [args]',
    '',
    '[feature] may be omitted after init: team picks $TEAM_FEATURE, else the feature whose workspace',
    'is the current checkout, else the only feature in .team/.',
    '',
    ...[...legacy, ...ported].map((c) => `  ${words(c.name, c.args)}  # ${c.summary}`),
    '',
    'team <command> --help: flags and refusals of a command.',
    'Call it as `team ...` or by path, never through a shell variable: the dashboard links the',
    'session to the Run from the command line plus the JSON marker team prints on stderr.',
    'Env: TEAM_FEATURE, TEAM_ORCA_BIN (orca), TEAM_ORCA_ENV (local), AGENT_SKILLS_DIR.',
    '',
  ].join('\n');
}

function formHelp(form: Form) {
  const flags = Object.entries(form.flags).map(([name, f]) => `      ${`--${name} ${f.value}`.padEnd(20)}${f.help}`);
  return [`  ${formArgs(form)}`, `      ${form.summary}`, ...flags];
}

export function commandHelp(command: Command) {
  return [
    ...command.forms.map((f) => `Usage: ${words('team', command.name, '[feature]', formArgs(f), Object.keys(f.flags).length > 0 ? '[flags]' : '')}`),
    '',
    command.summary,
    '',
    ...command.forms.flatMap(formHelp),
    '',
    'Refused:',
    ...command.refusals.map((r) => `  - ${r}`),
    '',
    'Example:',
    `  ${command.example}`,
    '',
  ].join('\n');
}
