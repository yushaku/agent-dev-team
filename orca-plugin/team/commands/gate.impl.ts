// PO gates as Orca decision gates (the dashboard measures gate wait), recorded in run.json.
import { join } from 'node:path';
import { object, text } from '../../ledger/json.ts';
import { loadConfig } from '../config/load.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { gateRecords } from '../state/gates.ts';
import { featureDir, hasState, inferFeature, readState, teamDir, updateState } from '../state/store.ts';
import type { Context } from './context.ts';
import { gateMissing, gateName, gateNameRule } from './gate.rules.ts';
import type { OpenFlags, ResolveFlags } from './gate.spec.ts';

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const say = (line: string) => process.stdout.write(line + '\n');

/** The feature's directory; reads config.yaml first, so a bad one is refused by every command. */
function directory(named: string | undefined) {
  loadConfig(join(teamDir(), 'config.yaml'));
  const feature = named ?? inferFeature();
  if (!hasState(feature)) {
    throw new Refusal(`no ${featureDir(feature)}/run.json; run: team init ${feature} --objective ...`);
  }
  return featureDir(feature);
}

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

export function openGate(this: Context, flags: OpenFlags, name: string) {
  const dir = directory(this.feature);
  if (!name) {
    throw new Refusal(`gate open: ${gateMissing.open.NAME}`);
  }
  checkName('open', name);
  const material = flags.material;
  if (!material) {
    throw new Refusal(`gate open: ${gateMissing.open.material}`);
  }
  // Under the lock from the check to the write, so two opens of one name cannot both reach Orca.
  let done = '';
  updateState(dir, (state) => {
    const tasks = object(state.tasks);
    const task = flags.task || Object.keys(tasks).at(-1);
    if (!task) {
      throw new Refusal('gate open: no Task in run.json; pass --task');
    }
    const record = Object.hasOwn(tasks, task) ? tasks[task] : undefined;
    if (typeof record !== 'object' || record === null || Array.isArray(record)) {
      throw new Refusal(`gate open: ${task} not in run.json as a Task record`);
    }
    const gates = gateRecords(state);
    if (gates.some((g) => g.name === name && g.status === 'open')) {
      throw new Refusal(`gate open: ${name} is already open; resolve it first (team gate resolve ${name} --answer ...)`);
    }
    const question = `[${name}] ${flags.question || `PO decision for ${name}`} (material: ${material})`;
    const args = ['orchestration', 'gate-create', '--task', task, '--question', question];
    const id = gateId(orcaCall(flags.options ? [...args, '--options', flags.options] : args));
    done = `gate ${name} opened: ${id} on ${task} (material ${material})`;
    return { ...state, gates: [...gates, { name, id, task, material, opened: now(), status: 'open' }] };
  });
  say(done);
}

export function resolveGate(this: Context, { answer }: ResolveFlags, key: string) {
  const dir = directory(this.feature);
  if (!key) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve['NAME|gate-id']}`);
  }
  checkName('resolve', key);
  if (!answer) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve.answer}`);
  }
  let id = '';
  updateState(dir, (state) => {
    const gates = gateRecords(state);
    const gate = gates.findLast((g) => g.status === 'open' && (g.name === key || g.id === key));
    if (!gate) {
      throw new Refusal(`gate resolve: no open gate ${key} in run.json (team gate list)`);
    }
    id = gate.id;
    orcaCall(['orchestration', 'gate-resolve', '--id', id, '--resolution', answer]);
    return { ...state, gates: gates.map((g) => (g.id === id ? { ...g, status: 'resolved', resolved: now() } : g)) };
  });
  say(`gate ${key} resolved: ${id}`);
}

export function listGates(this: Context) {
  for (const g of gateRecords(readState(directory(this.feature)))) {
    say([g.status, g.name, g.id, g.task, g.material].join('\t'));
  }
}
