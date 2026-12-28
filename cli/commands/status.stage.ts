// The Run's stage and the next `team` command, from run.json alone.
import { text } from '../config/json.ts';
import { gateRecords } from '../state/gates.ts';
import { covers, dispatched, type Facts, factsOf, type Task, tasksOf } from '../state/run.ts';
import type { State } from '../state/store.ts';

type Stage = { stage: string; next: string };

/** `value` as one shell argument. */
const quoted = (value: string) => (/^[\w./-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`);

/** What a new worker's spec needs beyond its work. */
const NEW_WORKER = '--catalog <alias> --selection "<why>"';

const roundKinds = new Set(['build', 'fix', 'review', 're-review']);
const kindOf = ([id, task]: [string, Task]) => factsOf(task, `tasks.${id}`)?.kind ?? '';

/** Before any round: gate1, then the first build. */
function planning(feature: string, state: State, tasks: [string, Task][]): string {
  const gates = gateRecords(state);
  const open = gates.find((g) => g.status === 'open');
  if (open) {
    return `team gate ${feature} resolve ${open.name} --answer "<answer>"`;
  }
  const ready = tasks.find(([, t]) => t.role === 'builder' && t.dispatches.length === 0);
  if (ready) {
    return `team dispatch ${feature} ${ready[0]}`;
  }
  return gates.some((g) => g.name === 'gate1')
    ? `team start ${feature} builder ${NEW_WORKER} --ticket <ticket>`
    : `team gate ${feature} open gate1 --material spec.md`;
}

/** The same work again, for a new Task of `role`. */
function startAgain(feature: string, role: string, facts: Facts | undefined) {
  const work = facts?.ticket ? `--ticket ${quoted(facts.ticket)}` : '--goal "<the same goal>" --scope "<the same scope>"';
  const round = facts?.round ? ` --kind ${facts.kind} --round ${String(facts.round)}` : '';
  return `team start ${feature} ${role} ${NEW_WORKER} ${work}${round}`;
}

/** A round whose worker ended without what the next round needs. */
function unfinished(feature: string, [id, task]: [string, Task]) {
  const verdict = text(task.verdict);
  if (!verdict) {
    return `team read ${feature} ${id} (the worker ends with team submit)`;
  }
  if (verdict === 'blocked' || verdict === 'failed') {
    return `team retry ${feature} ${id} --reason "<why>"`;
  }
  // A restarted review would lose its target: name no command rather than a wrong one.
  return task.role === 'reviewer' ? '-' : `${startAgain(feature, task.role, factsOf(task, `tasks.${id}`))} (${id} is "${verdict}")`;
}

/** A round Task that follows `last` and never got a worker (worker-start refused): it is dispatched, not made again. */
function waiting(feature: string, tasks: [string, Task][], [lastId, last]: [string, Task]) {
  const follows = ({ builds = [], review, fix, ...links }: NonNullable<Facts['links']>) =>
    last.role === 'reviewer' ? review === lastId && !fix : (builds.includes(lastId) || fix === lastId) && covers(links, last);
  const found = tasks.findLast(([id, t]) => {
    const links = t.dispatches.length === 0 ? factsOf(t, `tasks.${id}`)?.links : undefined;
    return links !== undefined && follows(links);
  });
  if (!found) {
    return;
  }
  const reuse = new Map([
    ['fix', ' --reuse builder'],
    ['re-review', ' --reuse reviewer'],
  ]);
  return `team dispatch ${feature} ${found[0]}${reuse.get(kindOf(found)) ?? ''}`;
}

function afterBuild(feature: string, last: [string, Task]): Stage {
  const facts = factsOf(last[1], `tasks.${last[0]}`);
  const fix = facts?.kind === 'fix';
  const stage = fix ? `fix round ${String(facts.round ?? 1)}` : 'building';
  if (last[1].verdict !== 'implemented') {
    return { stage, next: unfinished(feature, last) };
  }
  return { stage, next: fix ? `team rereview ${feature}` : `team review ${feature} --catalog <alias>` };
}

function afterReview(feature: string, state: State, tasks: [string, Task][], last: [string, Task]): Stage {
  const [id, task] = last;
  const stage = 'in review';
  if (task.verdict === 'changes requested') {
    const round = (factsOf(task, `tasks.${id}`)?.round ?? 0) + 1;
    return { stage, next: round > 2 ? `team fix ${feature} --round ${String(round)} (ask the PO first)` : `team fix ${feature}` };
  }
  if (task.verdict !== 'pass') {
    return { stage, next: unfinished(feature, last) };
  }
  const gate2 = gateRecords(state).findLast((g) => g.name === 'gate2' && g.task === id);
  if (gate2) {
    return { stage: 'Gate 2 resolved', next: `team close ${feature} (if accepted; the answer: ${JSON.stringify(gate2.answer)})` };
  }
  const ready = tasks.find(([, t]) => t.role === 'builder' && t.dispatches.length === 0);
  return {
    stage,
    next: ready ? `team dispatch ${feature} ${ready[0]}` : `team accept ${feature} (tickets left: team start ${feature} builder ${NEW_WORKER} --ticket <next>)`,
  };
}

export function stageOf(name: string, state: State): Stage {
  const feature = quoted(name);
  if (state.closed) {
    return { stage: 'closed', next: '-' };
  }
  if (gateRecords(state).some((g) => g.name === 'gate2' && g.status === 'open')) {
    return { stage: 'Gate 2 pending', next: `team gate ${feature} resolve gate2 --answer "<answer>"` };
  }
  const tasks = tasksOf(state);
  const solo = tasks.findLast(([, t]) => t.role === 'qc');
  const qc = solo?.[1];
  // An unfinished QC shows unless a round Task was made after it; a finished one never hides a round.
  if (solo && !solo[1].done && !tasks.slice(tasks.indexOf(solo)).some((entry) => roundKinds.has(kindOf(entry)))) {
    const output = factsOf(solo[1], `tasks.${solo[0]}`)?.output ?? '<report path>';
    return { stage: 'qc', next: `team submit ${quoted(output)} --verdict "<ship|fix first|needs human|blocked>"` };
  }
  const last = dispatched(tasks).findLast((entry) => roundKinds.has(kindOf(entry)));
  if (!last) {
    // After a QC, a Task may still wait for a worker: closing is not certain to be right.
    return qc?.done ? { stage: 'qc done', next: '-' } : { stage: 'planning', next: planning(feature, state, tasks) };
  }
  const got = last[1].role === 'reviewer' ? afterReview(feature, state, tasks, last) : afterBuild(feature, last);
  return { stage: got.stage, next: waiting(feature, tasks, last) ?? got.next };
}
