// A PO-invoked session (skills/qc) is its own worker: the same Run, spec, Task and prefilled report as a dispatched
// one, and a Dispatch to its own terminal, so the dashboard shows it in progress. team submit finishes it.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skillsDir } from '../config/env.ts';
import { array, object, text, unknown } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { identity } from '../orca/identity.ts';
import { rebind, writeSkeleton } from '../report/skeleton.ts';
import { mainCheckout } from '../state/repo.ts';
import { type Facts, runInfo, tasksOf, withTask } from '../state/run.ts';
import { featureDir, hasState, readState, updateState } from '../state/store.ts';
import { ignore } from '../workspace/links.ts';
import type { Context } from './context.ts';
import { ensureRun } from './init.impl.ts';
import { mark, note, say } from './output.ts';
import { factsIn } from './rounds.impl.ts';
import type { SoloFlags } from './solo.spec.ts';
import { nextNumber, refuseFill } from './spec.impl.ts';

const ROLE = 'qc';
type Info = ReturnType<typeof runInfo>;

function takeRun(run: string) {
  try {
    orcaCall(['orchestration', 'run-use', '--id', run]);
  } catch {
    note('team: run-use refused; task-create works only if this session already coordinates the Run');
  }
}

function createTask(dir: string, info: Info, goal: string, scope: string) {
  const specs = join(dir, 'specs');
  mkdirSync(specs, { recursive: true });
  const name = `${nextNumber(specs)}-${ROLE}`;
  const spec = join(specs, `${name}.md`);
  const skill = `${skillsDir()}/${ROLE}/SKILL.md`;
  const facts: Facts = {
    role: ROLE,
    kind: ROLE,
    round: null,
    cause: null,
    target: null,
    routing: null,
    refs: [],
    output: join(dir, 'reports', `${name}.md`),
    ticket: null,
    goal,
    scope,
  };
  const lines = [
    `Role: ${ROLE}`,
    `Run: ${info.run}`,
    `Measurement: ${JSON.stringify({ kind: ROLE, round: null, cause: null })}`,
    `Goal: ${goal}`,
    `Scope: ${scope}`,
    `Spec: none (PO-invoked ${ROLE} session)`,
    `Workspace: path:${info.path}, branch ${info.branch}.`,
    `Skills: ${skill}`,
    'Evidence: reproduced findings and the area coverage',
    `Output: ${facts.output} (prefilled; format: ${skill}, Report)`,
    '',
  ];
  writeFileSync(spec, lines.join('\n'), { flag: 'wx' });
  const title = `${ROLE}: ${goal.replaceAll(/\s+/g, ' ').slice(0, 70)}`;
  let receipt: Record<string, unknown>;
  try {
    receipt = object(orcaCall(['orchestration', 'task-create', '--run', info.run, '--spec-file', spec, '--task-title', title]));
  } catch (error) {
    rmSync(spec);
    note(`team: solo: task-create refused; removed ${spec}`);
    throw error;
  }
  const id = text(receipt.taskId) || text(receipt.id);
  if (!id) {
    throw new Refusal('solo: receipt has no taskId');
  }
  updateState(dir, (state) => withTask(state, id, { spec, title, dispatches: [], ...facts }));
  mark('task', info.run, { task: id });
  return { id, spec, output: facts.output };
}

/** Dispatches the Task to this session's own terminal; without one the Task runs on no Dispatch, and '' is returned. */
function dispatchToSelf(dir: string, run: string, id: string) {
  const { terminal } = identity();
  if (!terminal) {
    note('team: no Orca terminal in this session; the Task stays ready on the dashboard until team submit');
    updateState(dir, (state) => withTask(state, id, { self: undefined }));
    return '';
  }
  const receipt = object(orcaCall(['orchestration', 'dispatch', '--task', id, '--to', terminal, '--run', run]));
  const dispatch = text(object(receipt.dispatch).id) || text(receipt.dispatchId);
  if (!dispatch) {
    throw new Refusal(`${JSON.stringify(receipt)}\nteam: solo: dispatch receipt has no id`);
  }
  updateState(dir, (state) => withTask(state, id, { self: { dispatch, terminal } }));
  mark('dispatch', run, { task: id, dispatch });
  return dispatch;
}

/** The Dispatch the open Task still runs on, '' when it needs a new one. */
function currentDispatch(run: string, id: string, self: unknown) {
  const listed = array(unknown)(object(orcaCall(['orchestration', 'task-list', '--run', run])).tasks) ?? [];
  const dispatched = listed.map((t) => object(t)).some((t) => t.id === id && t.status === 'dispatched');
  return dispatched ? text(object(self).dispatch) : '';
}

export function runSolo(this: Context, flags: SoloFlags, feature: string) {
  refuseFill('solo', flags);
  const { goal, scope } = flags;
  if (!feature || feature.startsWith('-')) {
    throw new Refusal('solo: feature name required');
  }
  if (flags.role !== ROLE) {
    throw new Refusal(`solo: --role must be ${ROLE}`);
  }
  if (!goal) {
    throw new Refusal('solo: --goal required');
  }
  ignore(mainCheckout(), '.team'); // a repo without init-team does not ignore it yet
  const existed = hasState(feature);
  const handoff = { next: `${ROLE} works the Task itself (team solo), then team submit`, skills: ROLE };
  ensureRun({ objective: goal, base: flags.base, here: true }, feature, handoff);
  const dir = featureDir(feature);
  const state = readState(dir);
  const info = runInfo(state);
  if (existed) {
    // A new session must coordinate the Run before task-create; a live coordinator keeps it.
    takeRun(info.run);
  }
  const unfinished = tasksOf(state).findLast(([, task]) => task.role === ROLE && !task.done);
  let task: { id: string; spec: string; output: string };
  let dispatch = '';
  if (unfinished) {
    const [id, { spec, self }] = unfinished;
    task = { id, spec, output: factsIn(unfinished).output };
    note(`team: resuming ${id} (${spec})`);
    mark('task', info.run, { task: id });
    dispatch = currentDispatch(info.run, id, self);
  } else {
    task = createTask(dir, info, goal, scope || `set by the ${ROLE} session within the Goal`);
  }
  dispatch ||= dispatchToSelf(dir, info.run, task.id);
  dispatch ||= 'none';
  const about = { run: info.run, task: task.id, dispatch, workspace: info.path, branch: info.branch };
  if (!unfinished || !existsSync(task.output)) {
    writeSkeleton({ path: task.output, role: ROLE, ...about });
  } else {
    rebind(task.output, dispatch);
  }
  say(JSON.stringify({ feature, ...about, spec: task.spec, report: task.output }, null, 2));
}
