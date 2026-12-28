// What each Orca agent on this host can be launched with, from read-only local sources.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { array, object, parse, text, unknown } from '../../ledger/json.ts';
import { claudeConfigDir, env, userHome } from '../config/env.ts';

export type Model = { id: string; efforts: string[] };
export type Probe = {
  launch: { model: boolean; effort: string[] | null };
  models: Model[];
  modelsComplete: boolean;
  default: { model: string | null; effort: string | null };
  source: string | null;
  notes?: string;
};

const PI_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const items = (value: unknown) => array(unknown)(value) ?? [];

export function run(command: string, args: string[], timeout = 30_000) {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout, maxBuffer: 32 << 20, env });
  return r.status === 0 ? r.stdout : '';
}

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
function json(path: string) {
  try {
    return object(parse(read(path)));
  } catch {
    return {};
  }
}

function claudeAliases(help: string) {
  const start = help.indexOf('--model <model>');
  const block = start === -1 ? '' : help.slice(start).split(/\n\s{2}-/)[0];
  // Documented aliases (latest release of each family) plus the examples --help names.
  return [...new Set(['haiku', 'sonnet', 'opus', ...[...block.matchAll(/'([a-z0-9.-]+)'/g)].map((m) => m[1])])];
}

function claude(cli: string): Probe {
  const help = run(cli, ['--help']);
  const from = help.indexOf('--effort');
  const efforts = (from === -1 ? '' : (/\(([^)]*)\)/.exec(help.slice(from))?.[1] ?? '')).split(/,\s*/).filter(Boolean);
  const settings = json(join(claudeConfigDir(), 'settings.json'));
  return {
    launch: { model: true, effort: efforts },
    models: claudeAliases(help).map((id) => ({ id, efforts })),
    modelsComplete: false,
    default: { model: text(settings.model) || null, effort: text(settings.effortLevel) || null },
    source: 'claude --help (aliases), ~/.claude/settings.json',
    notes: 'Full model names work too. Orca refuses an effort the model lacks: haiku takes none.',
  };
}

function codex(): Probe {
  const cache = json(join(userHome(), '.codex/models_cache.json'));
  const models = items(cache.models)
    .map((m) => object(m))
    .filter((m) => m.visibility === 'list')
    .map((m) => ({
      id: text(m.slug),
      efforts: items(m.supported_reasoning_levels)
        .map((level) => text(level) || text(object(level).effort))
        .filter(Boolean),
    }));
  const toml = read(join(userHome(), '.codex/config.toml'));
  const get = (key: string) => new RegExp(String.raw`^${key}\s*=\s*"([^"]*)"`, 'm').exec(toml)?.[1] ?? null;
  return {
    launch: { model: true, effort: [...new Set(models.flatMap((m) => m.efforts))] },
    models,
    modelsComplete: models.length > 0,
    default: { model: get('model'), effort: get('model_reasoning_effort') },
    source: '~/.codex/models_cache.json, ~/.codex/config.toml',
  };
}

function pi(cli: string): Probe {
  const models = run(cli, ['--list-models'])
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((columns) => columns.length >= 5)
    .map((c) => ({ id: `${c[0] ?? ''}/${c[1] ?? ''}`, efforts: c[4] === 'yes' ? PI_LEVELS : [] }));
  const settings = json(join(userHome(), '.pi/agent/settings.json'));
  const provider = text(settings.defaultProvider);
  const model = text(settings.defaultModel);
  return {
    launch: { model: true, effort: PI_LEVELS },
    models,
    modelsComplete: models.length > 0,
    default: { model: provider && model ? `${provider}/${model}` : null, effort: text(settings.defaultThinkingLevel) || null },
    source: 'pi --list-models, ~/.pi/agent/settings.json',
    notes: 'Model is provider/id; Orca maps effort to the thinking level.',
  };
}

function opencode(cli: string): Probe {
  const models = run(cli, ['models'], 60_000)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[\w.-]+\/\S+$/.test(line))
    .map((id) => ({ id, efforts: [] }));
  return {
    launch: { model: true, effort: null },
    models,
    modelsComplete: models.length > 0,
    default: { model: null, effort: null },
    source: 'opencode models',
    notes: 'Orca: model selection needs an existing worktree; effort unsupported.',
  };
}

function hermes(): Probe {
  const block = /^model:\n((?:[ \t]+.*\n)+)/m.exec(read(join(userHome(), '.hermes/config.yaml')))?.[1] ?? '';
  const get = (key: string) => new RegExp(String.raw`^\s+${key}:\s*(\S+)`, 'm').exec(block)?.[1] ?? null;
  const provider = get('provider');
  const model = get('default');
  return {
    launch: { model: false, effort: null },
    models: [],
    modelsComplete: false,
    default: { model: provider && model ? `${provider}/${model}` : model, effort: null },
    source: '~/.hermes/config.yaml',
    notes: 'Orca launches it with the model from its own config: catalog model and effort must be null.',
  };
}

export const other = (): Probe => ({
  launch: { model: false, effort: null },
  models: [],
  modelsComplete: false,
  default: { model: null, effort: null },
  source: null,
  notes: 'No probe: Orca launches it with its own config; use model and effort null.',
});

export const probes = new Map<string, (cli: string) => Probe>(Object.entries({ claude, codex, pi, opencode, hermes }));
