// PO gates as Orca decision gates (the dashboard measures gate wait), recorded in run.json.
import { array, object, text, unknown } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { bindRun } from '../orca/run.ts';
import { type Gate, gateRecords, planningTasks } from '../state/gates.ts';
import { deliveryLock } from '../state/lock.ts';
import { runInfo } from '../state/run.ts';
import { readState, type State, updateState } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { gateMissing, gateName, gateNameRule } from './gate.rules.ts';
import type { OpenFlags, ResolveFlags } from './gate.spec.ts';
import { say } from './output.ts';

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

function gateId(result: unknown) {
  const r = object(result);
  const id = text(object(r.gate).id) || text(r.gateId) || text(r.id);
  if (!id) {
    throw new Refusal(`${JSON.stringify(result)}\nteam: gate: receipt has no gate id`);
  }
  return id;
}

/** Refused before Orca: an unknown flag that looks like no flag to the parser (`--x`) must not become a gate. */
function checkName(action: string, name: string) {
  if (!gateName.test(name)) {
    throw new Refusal(`gate ${action}: ${JSON.stringify(name)} refused: ${gateNameRule}`);
  }
}

function checkNotOpen(gates: Gate[], name: string) {
  if (gates.some((g) => g.name === name && g.status === 'open')) {
    throw new Refusal(`gate open: ${name} is already open; resolve it first (team gate resolve ${name} --answer ...)`);
  }
}

/**
 * Orca gates hang off a Task: with none yet, team creates one just to carry the gate and records it before using it.
 * One left without a gate (gate-create refused) is used again. Callers hold the delivery lock.
 */
function planningTask(dir: string, name: string) {
  let id = '';
  updateState(dir, (state) => {
    const gates = gateRecords(state);
    checkNotOpen(gates, name);
    const planning = planningTasks(state);
    id = planning.find((task) => !gates.some((g) => g.task === task)) ?? '';
    if (id) {
      return state;
    }
    const spec = `PO decision ${name} before any worker Task. It only carries the gate: never dispatch it.`;
    const args = ['orchestration', 'task-create', '--run', runInfo(state).run, '--spec', spec, '--task-title', `planning: ${name}`];
    const result = object(orcaCall(args));
    id = text(result.taskId) || text(result.id);
    if (!id) {
      throw new Refusal('gate open: task-create receipt has no taskId');
    }
    return { ...state, planning: [...planning, id] };
  });
  return id;
}

/**
 * The status Orca has for `task` now, to set it back after the gate. While an earlier gate on it is still open or not
 * restored, Orca shows that gate's effect: its stored status stands.
 */
function statusBefore(run: string, gates: Gate[], task: string) {
  const held = text(gates.findLast((g) => g.task === task && g.restore && !g.completed)?.restore);
  if (held) {
    return held;
  }
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', run])).tasks) ?? [];
  const status = text(object(listed.find((entry) => text(object(entry).id) === task)).status);
  if (!status) {
    throw new Refusal(`gate open: orca lists no status for ${task}, so it could not be restored; nothing was opened`);
  }
  return status;
}

/** The named Task, else the latest worker Task; '' when there is none yet. Refuses one that is no Task record. */
function gateTask(state: State, named: string | undefined) {
  if (typeof state.tasks !== 'object' || state.tasks === null || Array.isArray(state.tasks)) {
    throw new Refusal('run.json: tasks is not an object; fix the file, nothing was changed');
  }
  const tasks = object(state.tasks);
  const task = named || Object.keys(tasks).at(-1);
  if (!task) {
    return '';
  }
  const record = Object.hasOwn(tasks, task) ? tasks[task] : undefined;
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    throw new Refusal(`gate open: ${task} not in run.json as a Task record`);
  }
  return task;
}

export function openGate(this: Context, flags: OpenFlags, name: string) {
  const dir = open(this.feature).dir;
  if (!name) {
    throw new Refusal(`gate open: ${gateMissing.open.NAME}`);
  }
  checkName('open', name);
  const material = flags.material;
  if (!material) {
    throw new Refusal(`gate open: ${gateMissing.open.material}`);
  }
  const held = deliveryLock(dir);
  try {
    createGate(dir, flags, name, material);
  } finally {
    held.close();
  }
}

function createGate(dir: string, flags: OpenFlags, name: string, material: string) {
  const before = readState(dir);
  gateRecords(before);
  if (name === 'gate2' && before.closed) {
    throw new Refusal('gate open: the Run is closed; there is no delivery left to decide');
  }
  // Every local refusal before the session is bound to the Run.
  const named = gateTask(before, flags.task);
  checkNotOpen(gateRecords(before), name);
  if (!named) {
    planningTasks(before);
  }
  bindRun(text(before.run));
  const planning = named ? '' : planningTask(dir, name);
  // Under the lock from the check to the write, so two opens of one name cannot both reach Orca.
  let done = '';
  updateState(dir, (state) => {
    const task = planning || gateTask(state, flags.task);
    const gates = gateRecords(state);
    checkNotOpen(gates, name);
    // A planning Task has no worker: resolve completes it.
    const restore = planning ? '' : statusBefore(text(state.run), gates, task);
    const question = `[${name}] ${flags.question || `PO decision for ${name}`} (material: ${material})`;
    const args = ['orchestration', 'gate-create', '--task', task, '--question', question];
    const id = gateId(orcaCall(flags.options ? [...args, '--options', flags.options] : args));
    done = `gate ${name} opened: ${id} on ${task} (material ${material})`;
    return { ...state, gates: [...gates, { name, id, task, material, opened: now(), status: 'open', ...(restore ? { restore } : {}) }] };
  });
  say(done);
}

/**
 * The status to set the gate's Task to once Orca has resolved it; '' when there is none to set. Another open gate on
 * the Task keeps it blocked; the last one restores what it was before the first.
 */
function restoreOf(gate: Gate, gates: Gate[], carriers: string[]) {
  if (carriers.includes(gate.task)) {
    return 'completed';
  }
  const before = text(gate.restore);
  const held = gates.some((g) => g.id !== gate.id && g.task === gate.task && g.status === 'open');
  return before && held ? 'blocked' : before;
}

/** The open gate `key` to resolve, or the resolved one whose Task status is still to be restored. */
function gateToResolve(state: State, key: string, answer: string) {
  const gates = gateRecords(state);
  const carriers = planningTasks(state);
  const matches = gates.filter((g) => g.name === key || g.id === key);
  const pending = matches.findLast((g) => g.status === 'open');
  // Resolved, but its Task not restored (task-update failed): finish that, the decision is not sent again.
  const gate = pending ?? matches.findLast((g) => restoreOf(g, gates, carriers) && !g.completed);
  if (!gate) {
    throw new Refusal(`gate resolve: no open gate ${key} in run.json (team gate list)`);
  }
  if (!pending && gate.answer !== answer) {
    throw new Refusal(
      `gate resolve: ${key} is already resolved with ${JSON.stringify(gate.answer)}; that answer stands. Pass it again to finish restoring ${gate.task}`,
    );
  }
  return { gates, gate, pending, restore: restoreOf(gate, gates, carriers) };
}

/** Orca puts the Task back to ready on resolve: set it back, and record that it was. */
function restoreTask(dir: string, gate: Gate, status: string) {
  try {
    orcaCall(['orchestration', 'task-update', '--id', gate.task, '--status', status]);
  } catch (error) {
    if (!(error instanceof Refusal)) {
      throw error;
    }
    throw new Refusal(
      `${error.message}\nteam: gate resolve: ${gate.name} is resolved, but ${gate.task} is not back to ${status}; run team gate resolve ${gate.name} again with the same --answer to finish`,
    );
  }
  updateState(dir, (state) => ({ ...state, gates: gateRecords(state).map((g) => (g.id === gate.id ? { ...g, completed: now() } : g)) }));
}

export function resolveGate(this: Context, { answer }: ResolveFlags, key: string) {
  const dir = open(this.feature).dir;
  if (!key) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve['NAME|gate-id']}`);
  }
  checkName('resolve', key);
  if (!answer) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve.answer}`);
  }
  const before = readState(dir);
  gateToResolve(before, key, answer);
  bindRun(text(before.run));
  let found: ReturnType<typeof gateToResolve> | undefined;
  updateState(dir, (state) => {
    found = gateToResolve(state, key, answer);
    const { gates, gate, pending } = found;
    if (!pending) {
      return state;
    }
    orcaCall(['orchestration', 'gate-resolve', '--id', gate.id, '--resolution', answer]);
    return { ...state, gates: gates.map((g) => (g.id === gate.id ? { ...g, status: 'resolved', resolved: now(), answer } : g)) };
  });
  if (found?.restore) {
    restoreTask(dir, found.gate, found.restore);
  }
  say(`gate ${key} resolved: ${found?.gate.id ?? ''}`);
}

export function listGates(this: Context) {
  for (const g of gateRecords(readState(open(this.feature).dir))) {
    say([g.status, g.name, g.id, g.task, g.material].join('\t'));
  }
}
