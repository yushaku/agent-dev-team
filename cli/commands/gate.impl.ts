// PO gates as Orca decision gates (the dashboard measures gate wait), recorded in run.json.
import { object, text } from '../config/json.ts';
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
    const question = `[${name}] ${flags.question || `PO decision for ${name}`} (material: ${material})`;
    const args = ['orchestration', 'gate-create', '--task', task, '--question', question];
    const id = gateId(orcaCall(flags.options ? [...args, '--options', flags.options] : args));
    done = `gate ${name} opened: ${id} on ${task} (material ${material})`;
    return { ...state, gates: [...gates, { name, id, task, material, opened: now(), status: 'open' }] };
  });
  say(done);
}

/** The open gate `key` to resolve, or the resolved one whose planning Task is still to be completed. */
function gateToResolve(state: State, key: string, answer: string) {
  const gates = gateRecords(state);
  const carriers = planningTasks(state);
  const matches = gates.filter((g) => g.name === key || g.id === key);
  const pending = matches.findLast((g) => g.status === 'open');
  // Resolved, but its planning Task not completed (task-update failed): finish that, the decision is not sent again.
  const gate = pending ?? matches.findLast((g) => carriers.includes(g.task) && !g.completed);
  if (!gate) {
    throw new Refusal(`gate resolve: no open gate ${key} in run.json (team gate list)`);
  }
  if (!pending && gate.answer !== answer) {
    throw new Refusal(
      `gate resolve: ${key} is already resolved with ${JSON.stringify(gate.answer)}; that answer stands. Pass it again to finish completing ${gate.task}`,
    );
  }
  return { gates, carriers, gate, pending };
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
  let id = '';
  let planning = '';
  updateState(dir, (state) => {
    const { gates, carriers, gate, pending } = gateToResolve(state, key, answer);
    id = gate.id;
    planning = carriers.includes(gate.task) ? gate.task : '';
    if (!pending) {
      return state;
    }
    orcaCall(['orchestration', 'gate-resolve', '--id', id, '--resolution', answer]);
    return { ...state, gates: gates.map((g) => (g.id === id ? { ...g, status: 'resolved', resolved: now(), answer } : g)) };
  });
  if (planning) {
    // Orca puts the Task back to ready on resolve; no worker will ever take it.
    orcaCall(['orchestration', 'task-update', '--id', planning, '--status', 'completed']);
    updateState(dir, (state) => ({ ...state, gates: gateRecords(state).map((g) => (g.id === id ? { ...g, completed: now() } : g)) }));
  }
  say(`gate ${key} resolved: ${id}`);
}

export function listGates(this: Context) {
  for (const g of gateRecords(readState(open(this.feature).dir))) {
    say([g.status, g.name, g.id, g.task, g.material].join('\t'));
  }
}
