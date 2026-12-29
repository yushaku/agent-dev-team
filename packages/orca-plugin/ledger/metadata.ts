import { required, object, parse, text } from './json.ts';
import { env as processEnv } from './config.ts';
import type { TeamSkill } from './protocol.ts';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, normalize, resolve, relative } from 'node:path';
import { teamRoot } from './roots.ts';

export const home = homedir(),
  teams = teamRoot();
const skills = processEnv.AGENT_SKILLS_DIR || join(home, '.agents/skills');
/** Removed senior roles, kept so the dashboard still attributes their past Runs. */
export const SENIOR = ['senior-backend', 'senior-frontend'];
/** Every `team solo` role, past and present: the senior builders and qc (skills/qc, tests a branch). */
export const SOLO = [...SENIOR, 'qc'];
export function read(path: string) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}
export function ls(path: string) {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}
export function dir(path: string) {
  return statSync(path, { throwIfNoEntry: false })?.isDirectory();
}
export function installed(base: string) {
  return ls(base)
    .filter((n) => statSync(join(base, n, 'SKILL.md'), { throwIfNoEntry: false })?.isFile())
    .sort();
}
export function roleConfig() {
  const roles: Record<string, { agent: string | null; tier: string | null; text: string }> = {},
    known = ['anti-ai', 'security', 'perf-a11y'];
  for (const name of installed(join(teams, 'skills'))) {
    if (name.startsWith('team-')) {
      const role = name.slice(5);
      known.push(role);
      const text = read(join(teams, 'skills', name, 'SKILL.md')).match(/\*\*Runs on:\*\*\s*(.+)/)?.[1];
      if (text) {
        roles[role] = {
          agent: null,
          tier: text.match(/tier (top|work|fast)/)?.[1] || null,
          text: text.trim().slice(0, 200),
        };
      }
    } else if (['orchestrator', 'researcher', 'solution-architect', ...SOLO].includes(name)) {
      known.push(name);
    }
  }
  return {
    roles_cfg: { tiers: {}, order: ['fast', 'work', 'top'], roles },
    known_roles: known.sort(),
    skills_installed: installed(skills),
  };
}
export function checkout(cwd: string) {
  if (!cwd) {
    return null;
  }
  for (let root = resolve(cwd); ; root = dirname(root)) {
    const git = join(root, '.git'),
      st = statSync(git, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      return root;
    }
    if (st?.isFile()) {
      const target = resolve(
        root,
        read(git)
          .trim()
          .replace(/^gitdir: /, ''),
      );
      const common = read(join(target, 'commondir')).trim();
      return common ? dirname(resolve(target, common)) : null;
    }
    if (dirname(root) === root) {
      return null;
    }
  }
}
/** The repo name of work done outside any Git repository; the dashboard's repo filter leaves it out. */
export const NO_REPO = '(ngoài repo)';
/** [repo, worktree] of a folder, or [NO_REPO, its path]. Only a Git checkout is a repo, or a folder in Orca's worktree area: its checkout is deleted after delivery. */
export function repoOf(cwd: string) {
  if (!cwd) {
    return [NO_REPO, '?'];
  }
  const p = normalize(cwd),
    root = checkout(p);
  if (root) {
    return [basename(root), p === root || p.startsWith(root + '/') ? '(main)' : basename(p)];
  }
  const [r, w] = p.startsWith(home + '/orca/workspaces/') ? p.slice((home + '/orca/workspaces/').length).split('/') : [];
  return r && w ? [r, w] : [NO_REPO, p === home || p.startsWith(home + '/') ? '~' + p.slice(home.length) : p];
}
const orcaSkills = new Map<string, { at: number; text: string }>();
function orcaSkill(name = '') {
  const now = Date.now(),
    cached = orcaSkills.get(name);
  if (cached && now - cached.at < 600000) {
    return cached.text;
  }
  let text = '';
  try {
    text = execFileSync('orca', ['skills', ...(name ? ['get', name] : ['list'])], {
      encoding: 'utf8',
      timeout: name ? 15000 : 10000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    /* Optional skill metadata may be unavailable. */
  }
  orcaSkills.set(name, { at: now, text });
  return text;
}
function listed(name: string) {
  return orcaSkill()
    .split('\n')
    .some((line) => line.match(/^([a-z0-9][a-z0-9-]*):/)?.[1] === name);
}
/** `skillRoots` are extra directories under the home directory (an Agent's own skills, shown as `label`) searched when no other lookup finds the skill. */
export function skillDoc(name: string, skillRoots: { path: string; label: string }[] = []): TeamSkill | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(name)) {
    return null;
  }
  const path = join(skills, name, 'SKILL.md');
  let body = read(path),
    source = 'không tìm thấy',
    origin = 'missing',
    where: string | null = null,
    refs: string[] = [];
  const local = statSync(path, { throwIfNoEntry: false })?.isFile();
  if (local) {
    ({ origin, source, where, refs } = localSkill(name, path));
  } else {
    if (listed(name)) {
      origin = 'orca';
      source = 'orca skills get';
      body = orcaSkill(name);
      if (body) {
        where = 'orca skills get ' + name;
      }
    } else {
      ({ source, where } = findAgentSkill(skillRoots, name, source, where));
    }
  }
  const front = /^---\s*\n([\s\S]*?)\n---\s*\n/.exec(body);
  return {
    name,
    origin,
    source,
    body: local || body ? body.slice(front?.[0].length || 0) : null,
    refs,
    path: where,
    ...(local || body
      ? {
          description: (front?.[1].match(/^description\s*:\s*(.*)$/m)?.[1] || '').trim().replace(/^(['"])(.*)\1$/, '$2'),
        }
      : {}),
  };
}

function findAgentSkill(skillRoots: { path: string; label: string }[], name: string, source: string, where: string | null) {
  const stack = skillRoots.map((root) => ({ dir: join(home, root.path), label: root.label }));
  while (stack.length) {
    const { dir: p, label } = required(stack.pop());
    if (basename(p) === name && read(join(p, 'SKILL.md'))) {
      source = 'chỉ ở ' + label;
      where = '~/' + relative(home, join(p, 'SKILL.md'));
      break;
    }
    try {
      for (const e of readdirSync(p, { withFileTypes: true })) {
        if (e.isDirectory()) {
          stack.push({ dir: join(p, e.name), label });
        }
      }
    } catch {
      /* Optional skill metadata may be unavailable. */
    }
  }
  return { source, where };
}

function localSkill(name: string, path: string) {
  let origin = 'dl',
    source: string;
  const real = dirname(realpathSync(path)),
    lockPath = processEnv.AGENT_SKILL_LOCK || join(dirname(skills), '.skill-lock.json');
  let lock: { source?: string } | undefined;
  try {
    const entry = object(object(parse(read(lockPath))).skills)[name];
    if (entry) {
      lock = { source: text(object(entry).source) };
    }
  } catch {
    /* Optional skill metadata may be unavailable. */
  }
  if (real.startsWith(join(teams, 'skills') + '/')) {
    origin = 'own';
    source = 'đội tự viết';
  } else if (lock) {
    source = lock.source || 'skill-lock';
  } else {
    source = 'không rõ nguồn';
    for (let p = real; p.startsWith(dirname(realpathSync(skills)) + '/'); p = dirname(p)) {
      if (dir(join(p, '.git'))) {
        source = basename(p) + ' (git clone)';
        break;
      }
    }
  }
  if (source === 'không rõ nguồn' && listed(name)) {
    source = 'Orca';
  }
  const where = path.startsWith(home + '/') ? '~/' + relative(home, path) : path;
  const refs = ls(join(dirname(path), 'references'))
    .filter((x) => !x.startsWith('.'))
    .sort();

  return { origin, source, where, refs };
}
