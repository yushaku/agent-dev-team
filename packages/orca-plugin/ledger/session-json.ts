import { array, boolean, dictionary, fields, nullable, number, pair, parse, object, requiredFields, string } from './json.ts';
import type { Session, Span } from './session.ts';

const time = nullable(number);
const context = requiredFields({ cwd: nullable(string), branch: nullable(string) });
const readContext = (value: unknown) => {
  const base = context(value);
  return base ? { ...base, ...fields({ branch_source: string })(value) } : undefined;
};
const tokens = requiredFields({ fresh: number, cacheRead: number, cacheWrite: number, output: number, reasoning: number });
const readSpan = (value: unknown): Span | undefined => {
  const base = requiredFields({ ts: time, model: string, effort: nullable(string), tokens, key: nullable(string), kind: string })(value);
  if (!base || (base.kind !== 'call' && base.kind !== 'aggregate' && base.kind !== 'residual')) {
    return undefined;
  }
  const result: Span = { ...base, kind: base.kind };
  const source = object(value);
  if ('context' in source) {
    result.context = readContext(source.context);
  }
  return result;
};
const event = pair(string, time);
const readBase = requiredFields({
  agent: string,
  id: string,
  cwd: nullable(string),
  branch: nullable(string),
  start: time,
  end: time,
  originator: nullable(string),
  skills: array(event),
  tasks: array(event),
  subagent: boolean,
  spans: array(readSpan),
  preview: string,
  role_line: nullable(string),
  discussion: nullable(string),
});
const extraShape = {
  sid: nullable(string),
  hooks: dictionary(pair(time, string)),
  dispatcher: boolean,
  search: array(event),
  runs: array(event),
  branch_segments: array((value: unknown) => {
    const ctx = readContext(value),
      at = requiredFields({ at: time })(value);
    return ctx && at ? { ...ctx, ...at } : undefined;
  }),
  title: string,
  tool_count: number,
  discussion_read: nullable(string),
  auxiliary: boolean,
};
const readExtra = fields(extraShape);
export function sessionJson(text: string): Session {
  const value = parse(text),
    base = readBase(value),
    extra = readExtra(value);
  if (!base || !extra) {
    throw new Error('Invalid cached session');
  }
  for (const [key, item] of Object.entries(extra)) {
    if (Object.hasOwn(extraShape, key)) {
      Object.assign(base, { [key]: item });
    }
  }
  return base;
}
