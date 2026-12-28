// Orca's Tasks of the Run joined with run.json: Dispatch, report path, stored verdict.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { array, object, text, unknown } from '../config/json.ts';
import { orcaCall } from '../orca/client.ts';
import { factsOf, runInfo, type Task, tasksOf } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { say } from './output.ts';
import type { StatusFlags } from './status.spec.ts';

const HANDOFF_LINES = 40;
const roundKinds = ['build', 'fix', 'review', 're-review'];

function rowOf(entry: unknown, tasks: Map<string, Task>) {
  const listed = object(entry);
  const id = text(listed.id);
  const status = text(listed.status);
  const task = tasks.get(id);
  const facts = task && factsOf(task, `tasks.${id}`);
  const stored = text(task?.verdict);
  const finished = status === 'completed' || status === 'failed';
  const row = {
    task: id,
    status,
    title: text(listed.title),
    dispatch: task?.dispatches.at(-1)?.id ?? '-',
    report: facts?.output ?? '',
    verdict: stored || (finished ? 'missing' : '-'),
  };
  // A failed Task without a verdict was cancelled: no round follows it.
  const waits = status === 'completed' || (finished && stored !== '');
  return { row, unprocessed: waits && facts !== undefined && roundKinds.includes(facts.kind) && !task?.processed };
}

function table(rows: string[][]) {
  const widths = (rows[0] ?? []).map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  return rows.map((r) =>
    r
      .map((cell, i) => cell.padEnd(widths[i] ?? 0))
      .join('  ')
      .trimEnd(),
  );
}

export function runStatus(this: Context, { json }: StatusFlags) {
  const { dir, feature } = open(this.feature);
  const state = readState(dir);
  const { run, path, branch } = runInfo(state);
  const tasks = new Map(tasksOf(state));
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', run])).tasks) ?? [];
  const all = listed.map((entry) => rowOf(entry, tasks));
  const rows = all.map(({ row }) => row);
  const handoff = join(dir, 'handoff.md');
  const length = existsSync(handoff) ? readFileSync(handoff, 'utf8').trimEnd().split('\n').length : 0;
  const warnings = [
    ...all
      .filter(({ unprocessed }) => unprocessed)
      .map(({ row }) => `not processed: ${relative(dir, row.report)} (team review, fix, rereview or accept records it)`),
    ...(length > HANDOFF_LINES ? [`handoff.md has ${String(length)} lines; keep it under ${String(HANDOFF_LINES)}`] : []),
  ];
  if (json) {
    say(JSON.stringify({ feature, run, tasks: rows, warnings }, null, 2));
    return;
  }
  say(`${feature}  Run ${run}  ${path} (${branch})`);
  for (const line of table(rows.map((r) => [r.task, r.status, r.dispatch, r.title, basename(r.report) || '-', r.verdict]))) {
    say(line);
  }
  for (const warning of warnings) {
    say(`warn: ${warning}`);
  }
}
