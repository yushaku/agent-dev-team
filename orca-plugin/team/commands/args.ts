// Flags of a command from its declaration. Every flag takes a value, which may start with a dash.
import { parseArgs } from 'node:util';
import { Refusal } from '../config/refusal.ts';
import type { Flag } from './types.ts';

export function flagValues(label: string, args: string[], flags: Record<string, Flag>) {
  const options = Object.fromEntries(Object.keys(flags).map((name) => [name, { type: 'string' as const }]));
  const { tokens } = parseArgs({ args, options, strict: false, allowPositionals: true, tokens: true });
  const values: Record<string, string> = {};
  for (const token of tokens) {
    if (token.kind !== 'option' || !Object.hasOwn(flags, token.name)) {
      throw new Refusal(`${label}: unknown ${args[token.index] ?? ''}`);
    }
    if (token.value === undefined) {
      throw new Refusal(`${label}: ${token.rawName} needs a value`);
    }
    values[token.name] = token.value;
  }
  return values;
}

/** `--help` or `-h` given as an argument of its own, not as the value of a flag. */
export function wantsHelp(args: string[], forms: { flags: Record<string, Flag> }[]) {
  const takesValue = new Set(forms.flatMap((f) => Object.keys(f.flags).map((name) => `--${name}`)));
  return args.some((arg, i) => (arg === '--help' || arg === '-h') && !takesValue.has(args[i - 1] ?? ''));
}
