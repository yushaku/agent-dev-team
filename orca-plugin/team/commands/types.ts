export type Flag = { value: string; help: string };
/** One way to call a command; `action` is the first word after the feature, when the command has several. */
export type Form = { action?: string; args: string; summary: string; flags: Record<string, Flag> };
export type Command = {
  name: string;
  summary: string;
  forms: Form[];
  refusals: string[];
  example: string;
  run(argv: string[]): void;
};
