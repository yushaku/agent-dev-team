// What every spec declares its flags and help with.

/** Flags without a prototype: Stricli looks a flag up by name, so `--constructor` would otherwise pass as one. */
export const flags = <T extends object>(declared: T) => Object.assign(Object.create(null) as T, declared);

/** A flag taking one value; `app.ts` words the error of a missing required one. */
export const value = (placeholder: string, brief: string) => ({ kind: 'parsed', parse: String, placeholder, brief }) as const;
export const optional = (placeholder: string, brief: string) => ({ ...value(placeholder, brief), optional: true }) as const;
export const repeatable = (placeholder: string, brief: string) => ({ ...optional(placeholder, brief), variadic: true }) as const;
/** A flag that takes no value and has no `--no-` form. */
export const toggle = (brief: string) => ({ kind: 'boolean', brief, optional: true, withNegated: false }) as const;

export const positional = (placeholder: string, brief: string) => ({ kind: 'tuple', parameters: [{ parse: String, placeholder, brief }] }) as const;

export const help = (summary: string, refusals: string[], example: string) =>
  [summary, '', 'Refused:', ...refusals.map((r) => `  - ${r}`), '', 'Example:', `  ${example}`].join('\n');

export const parseRefusal = 'an unknown flag or argument, a flag given twice, a value given to a flag that takes none';
export const stateRefusals = ['no run.json for the feature or a malformed record in it, a config.yaml outside the YAML subset', parseRefusal];
/** The commands that act on the feature's Run in Orca. */
export const runRefusal = "another Run bound to this session (team binds run.json's Run and says so) that Orca refuses to replace";
