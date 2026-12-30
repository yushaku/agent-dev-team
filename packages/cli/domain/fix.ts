// A fix is run as printed. When the bare command would pick another Run (or none), each `team` command in it names the feature.

/** Commands whose `--feature` picks the Run. `init` and `inbox` take none, or one of another meaning. */
const takesFeature = new Set([
  'dispatch',
  'submit',
  'integrate',
  'close',
  'status',
  'next',
  'log',
  'gate open',
  'gate resolve',
  'retro add',
  'retro list',
  'tracker pending',
  'tracker done',
  'tracker link',
]);

const command = /\bteam ((?:gate|retro|tracker) [a-z]+|[a-z]+)([^,;]*)/g;

/** `--feature <feature>` after the command words of every `team` command in `text` that takes it and does not name one yet. */
export const nameFeature = (text: string, feature: string): string =>
  text.replaceAll(command, (whole, words: string, rest: string) =>
    takesFeature.has(words) && !rest.includes('--feature') ? `team ${words} --feature ${feature}${rest}` : whole,
  );
