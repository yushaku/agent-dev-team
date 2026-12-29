import { env as processEnv } from '../config.ts';
import { attempts, sequence } from '../iteration.ts';
import { setTimeout as sleep } from 'node:timers/promises';
// LIFO teardown for fixtures that acquire listeners, ingest runners, timers or workers.
// Register each release with defer() right after acquiring the resource, so a failing assertion still runs it.
import type { TestContext } from 'node:test';

export type Teardown = () => unknown;

/** One t.after() hook that runs every deferred release, last registered first; one failing release does not skip the others. */
export function teardowns(t: TestContext, last: Teardown = () => {}) {
  const stack: Teardown[] = [];
  t.after(async () => {
    const errors: unknown[] = [];
    for await (const fn of sequence(stack.reverse())) {
      try {
        await fn();
      } catch (e) {
        errors.push(e);
      }
    }
    try {
      await last();
    } catch (e) {
      errors.push(e);
    }
    if (errors.length) {
      throw errors[0];
    }
  });
  return (fn: Teardown) => void stack.push(fn);
}

/** Restores the process environment after a host fixture, including keys introduced during the test. */
export function setEnvironment(defer: (fn: Teardown) => unknown, ...values: NodeJS.ProcessEnv[]) {
  const saved = { ...processEnv };
  Object.assign(processEnv, ...values);
  defer(() => {
    for (const key of Object.keys(processEnv)) {
      if (!(key in saved)) {
        Reflect.deleteProperty(processEnv, key);
      }
    }
    Object.assign(processEnv, saved);
  });
}

export async function waitForDashboard(read: () => Promise<Record<string, unknown>>): Promise<Record<string, unknown> | undefined> {
  for await (const attempt of attempts()) {
    if (attempt >= 100) {
      break;
    }
    const data = await read().catch((): undefined => {});
    if (data) {
      return data;
    }
    await sleep(100);
  }
}
