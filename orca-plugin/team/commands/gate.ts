// PO gates as Orca decision gates (the dashboard measures gate wait), recorded in run.json.
import { join } from 'node:path';
import { object, text } from '../../ledger/json.ts';
import { loadConfig } from '../config/load.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { gateRecords } from '../state/gates.ts';
import { featureDir, hasState, inferFeature, readState, teamDir, updateState } from '../state/store.ts';
import { flagValues } from './args.ts';
import type { Command, Form } from './types.ts';

const open: Form = {
  action: 'open',
  args: '<NAME>',
  summary: 'create the gate on a Task, material path in its question; NAME is gate1, gate2, g-ui, g-pr, g-reply, g-scope or any label',
  flags: {
    material: { value: 'PATH', help: 'the document the PO decides on (required)' },
    question: { value: 'TEXT', help: 'the question (default: "PO decision for <NAME>")' },
    task: { value: 'ID', help: 'Task of the gate (default: the latest Task)' },
    options: { value: 'JSON', help: 'answer options, passed to Orca' },
  },
};
const resolve: Form = {
  action: 'resolve',
  args: '<NAME|gate-id>',
  summary: "pass the PO's answer and close the latest open gate of that name",
  flags: { answer: { value: 'TEXT', help: "the PO's answer (required)" } },
};
const list: Form = { action: 'list', args: '', summary: 'status, name, gate id, Task and material of every gate', flags: {} };

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const say = (line: string) => process.stdout.write(line + '\n');

function gateId(result: unknown) {
  const r = object(result);
  const id = text(object(r.gate).id) || text(r.gateId) || text(r.id);
  if (!id) {
    throw new Refusal(`${JSON.stringify(result)}\nteam: gate: receipt has no gate id`);
  }
  return id;
}

function openGate(dir: string, argv: string[]) {
  const [name = '', ...rest] = argv;
  if (!name || name.startsWith('--')) {
    throw new Refusal('gate open: NAME required (gate1, gate2, ...)');
  }
  const flags = flagValues('gate open', rest, open.flags);
  const material = flags.material;
  if (!material) {
    throw new Refusal('gate open: --material PATH required (the document the PO decides on)');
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

function resolveGate(dir: string, argv: string[]) {
  const [key = '', ...rest] = argv;
  if (!key) {
    throw new Refusal('gate resolve: NAME or gate id required');
  }
  const { answer } = flagValues('gate resolve', rest, resolve.flags);
  if (!answer) {
    throw new Refusal("gate resolve: --answer TEXT required (the PO's answer)");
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

function listGates(dir: string, argv: string[]) {
  flagValues('gate list', argv, list.flags);
  for (const g of gateRecords(readState(dir))) {
    say([g.status, g.name, g.id, g.task, g.material].join('\t'));
  }
}

const actions = new Map([
  ['open', openGate],
  ['resolve', resolveGate],
  ['list', listGates],
]);

function run(argv: string[]) {
  loadConfig(join(teamDir(), 'config.yaml'));
  const named = argv[0] && hasState(argv[0]) ? argv[0] : undefined;
  const feature = named ?? inferFeature();
  const [action, ...rest] = named ? argv.slice(1) : argv;
  if (!action) {
    throw new Refusal('gate: open|resolve|list required');
  }
  if (!hasState(feature)) {
    throw new Refusal(`no ${featureDir(feature)}/run.json; run: team init ${feature} --objective ...`);
  }
  const handler = actions.get(action);
  if (!handler) {
    throw new Refusal(`gate: unknown ${action} (open|resolve|list)`);
  }
  handler(featureDir(feature), rest);
}

export const gate: Command = {
  name: 'gate',
  summary: 'PO gates as Orca decision gates: open, resolve, list (accept opens gate2 itself)',
  forms: [open, resolve, list],
  refusals: [
    'open: no --material, no Task in run.json, a --task not in run.json, or an open gate of the same NAME',
    'resolve: no --answer, or no open gate of that NAME or id',
    'any: no run.json for the feature, malformed gates in it, an unknown flag, argument or action, a config.yaml outside the YAML subset',
  ],
  example: 'team gate open gate1 --material .team/csv/spec.md',
  run,
};
