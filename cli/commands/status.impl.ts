// Orca's Tasks of the Run joined with run.json: Dispatch, report path, stored verdict.
import { basename, relative } from 'node:path';
import { array, object, text, unknown } from '../config/json.ts';
import { orcaCall } from '../orca/client.ts';
import { planningTasks } from '../state/gates.ts';
import { factsOf, runInfo, type Task, tasksOf } from '../state/run.ts';
import { readState } from '../state/store.ts';
import type { Context } from './context.ts';
import { openRun } from './feature.ts';
import { say } from './output.ts';
import { stageOf } from './status.stage.ts';
import type { StatusFlags } from './status.spec.ts';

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
  // A Task that never had a worker has no report to wait for.
  const ran = finished && task !== undefined && task.dispatches.length > 0;
  // `close --stop-workers` stopped this Dispatch before it wrote a report; a later Dispatch owes one again.
  const stopped = !stored && task !== undefined && task.cancelled === task.dispatches.at(-1)?.id;
  return { row, unprocessed: ran && facts !== undefined && roundKinds.includes(facts.kind) && !task.processed && !stopped };
}

const settle = (verdict: string) =>
  verdict === 'missing' ? 'no stored verdict: team submit by its worker, or team retry' : 'team review, fix, rereview or accept records it';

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
  const { dir, feature } = openRun(this.feature);
  const state = readState(dir);
  const { run, path, branch } = runInfo(state);
  const tasks = new Map(tasksOf(state));
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', run])).tasks) ?? [];
  const planning = new Set(planningTasks(state));
  const all = listed.filter((entry) => !planning.has(text(object(entry).id))).map((entry) => rowOf(entry, tasks));
  const rows = all.map(({ row }) => row);
  const warnings = all.filter(({ unprocessed }) => unprocessed).map(({ row }) => `not processed: ${relative(dir, row.report)} (${settle(row.verdict)})`);
  const { stage, next } = stageOf(feature, state);
  if (json) {
    say(JSON.stringify({ feature, run, stage, next, tasks: rows, warnings }, null, 2));
    return;
  }
  say(`${feature}  Run ${run}  ${path} (${branch})`);
  say(`stage: ${stage}`);
  say(`next: ${next}`);
  for (const line of table(rows.map((r) => [r.task, r.status, r.dispatch, r.title, basename(r.report) || '-', r.verdict]))) {
    say(line);
  }
  for (const warning of warnings) {
    say(`warn: ${warning}`);
  }
}
