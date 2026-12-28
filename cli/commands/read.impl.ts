import { array, object, text, unknown } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { dispatchOf, tasksOf } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { say } from './output.ts';
import type { ReadFlags } from './read.spec.ts';

const MAX_PAGES = 50;
const SHOWN = 1200;
const items = (value: unknown) => array(unknown)(value) ?? [];

/** worker-read pages from the start of the transcript: follow the cursor to reach the tail. */
function transcript(dispatch: string) {
  const messages: unknown[] = [];
  let cursor = '';
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const args = ['orchestration', 'worker-read', '--dispatch', dispatch];
    const read = object(object(orcaCall(cursor ? [...args, '--cursor', cursor] : args)).transcript);
    messages.push(...items(read.messages));
    cursor = text(read.nextCursor);
    if (!cursor) {
      break;
    }
  }
  return messages;
}

/** The text of a message; a tool call or result has none. */
const textOf = (message: Record<string, unknown>) =>
  items(message.blocks)
    .map((block) => object(block))
    .flatMap((block) => (block.type === 'text' ? [text(block.text)] : []))
    .join('\n');

export function runRead(this: Context, { last = '5' }: ReadFlags, ref: string) {
  const { dir } = open(this.feature);
  if (!/^[1-9]\d*$/.test(last)) {
    throw new Refusal(`read: --last ${last} is not a positive number`);
  }
  const { id, dispatch } = dispatchOf(tasksOf(readState(dir)), 'read', ref);
  const messages = transcript(dispatch.id)
    .map((message) => object(message))
    .map((message) => ({ role: text(message.role), body: textOf(message) }))
    .filter(({ body }) => body !== '');
  say(`${id}  ${dispatch.id}`);
  for (const { role, body } of messages.slice(-Number(last))) {
    say(`--- ${role}\n${body.slice(0, SHOWN)}`);
  }
}
