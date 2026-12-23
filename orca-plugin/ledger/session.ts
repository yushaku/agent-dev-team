import { required, object, parse, text } from './json.ts';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { SOLO, teams } from './metadata.ts';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
const solutionArchitect = 'solution-architect';

export type Time = number | null;
type Event = [string, Time];
export type Context = { cwd: string | null; branch: string | null; branch_source?: string };
/** One unit of token usage: `output` includes reasoning where the source reports it that way, `reasoning` is its detail and is never added again. */
export type Span = {
  ts: Time;
  model: string;
  effort: string | null;
  tokens: { fresh: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number };
  key: string | null;
  kind: 'call' | 'aggregate' | 'residual';
  context?: Context;
};
/** Builds a Span; `context` is left out when the source has none. */
export function span(ts: Time, model: string, effort: string | null, tokens: Span['tokens'], key: string | null, kind: Span['kind'], context?: Context): Span {
  const s: Span = { ts, model, effort, tokens, key, kind };
  if (context) {
    s.context = context;
  }
  return s;
}
export interface Session {
  agent: string;
  id: string;
  cwd: string | null;
  branch: string | null;
  start: Time;
  end: Time;
  originator: string | null;
  skills: Event[];
  tasks: Event[];
  subagent: boolean;
  spans: Span[];
  preview: string;
  role_line: string | null;
  discussion: string | null;
  sid?: string | null;
  hooks?: Record<string, [Time, string]>;
  dispatcher?: boolean;
  search?: Event[];
  runs?: Event[];
  branch_segments?: (Context & { at: Time })[];
  title?: string;
  tool_count?: number;
  discussion_read?: string | null;
  /** A helper session (an Agent's auto-review, say), not the dispatched worker: counted in usage, never compared with the Task's routing. */
  auxiliary?: boolean;
}
export type TextPart = { type?: string; text?: string };

export const tsOf = (s?: string | null): Time => {
  if (!s) {
    return null;
  }
  const stamp = s.replace(' ', 'T');
  const ms = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(stamp) ? stamp : stamp + 'Z');
  if (!Number.isFinite(ms)) {
    return null;
  }
  return Math.floor(ms / 1000) + Number('0.' + String(stamp.match(/\.(\d+)/)?.[1]?.slice(0, 6) || 0));
};
export function json(text: string | null | undefined) {
  try {
    // JSON.parse converts its argument to a string first: null parses as null, undefined throws (and returns null here).
    return parse(text as string);
  } catch {
    return null;
  }
}
export const aliases: Record<string, string> = Object.fromEntries(
  Object.entries({
    builder: 'build fix qa qa-tests delivery deliver poc',
    reviewer: 'review re-review review+security verify',
    'doc-keeper': 'docs doc',
    designer: 'design ux',
    'perf-a11y': 'perf a11y',
    orchestrator: 'close',
    'tech-lead': 'product spec pm tidy plan arch architect',
    researcher: 'research',
    'support-engineer': 'investigate investigator support',
    [solutionArchitect]: 'solution sa solution-architect arch-review',
  }).flatMap(([role, words]) => words.split(' ').map((w) => [w, role])),
);
const roleFile =
  /(?:roles|checks)\/([a-z0-9-]+)\.md|skills\/(researcher|solution-architect|senior-backend|senior-frontend|qc)\/SKILL\.md|skills\/team-([a-z0-9-]+)\//;
export function role(word: string) {
  if (Object.hasOwn(aliases, word)) {
    return aliases[word];
  }
  if (['anti-ai', 'security', 'perf-a11y', 'tech-lead', 'designer'].includes(word)) {
    return word;
  }
  if (!/^[a-z0-9-]+$/.test(word)) {
    return null;
  }
  const skill = ['orchestrator', solutionArchitect, 'researcher', ...SOLO].includes(word) ? word : 'team-' + word;
  return existsSync(join(teams, 'skills', skill, 'SKILL.md')) ? word : null;
}
export function newSession(agent: string, id: string): Session {
  return {
    agent,
    id,
    cwd: null,
    branch: null,
    start: null,
    end: null,
    originator: null,
    skills: [],
    tasks: [],
    hooks: {},
    dispatcher: false,
    subagent: false,
    spans: [],
    preview: '',
    role_line: null,
    discussion: null,
  };
}
export function command(args: unknown) {
  let v = typeof args === 'string' ? json(args) : args;
  if (!v && typeof args === 'string') {
    return Array.from(args.matchAll(/\bcmd\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/gs), (m) => m[2].replaceAll('\\n', '\n')).join('\n');
  }
  if (v && !Array.isArray(v) && typeof v === 'object') {
    v = object(v).command || object(v).cmd;
  }
  if (Array.isArray(v)) {
    return v.filter((x) => String(x).includes(' ')).join('\n') || v.join(' ');
  }
  return typeof v === 'string' ? v : '';
}
const valueFlags = new Set([
  '-g',
  '--glob',
  '-t',
  '--type',
  '-T',
  '--type-not',
  '-m',
  '--max-count',
  '-A',
  '-B',
  '-C',
  '--include',
  '--exclude',
  '--exclude-dir',
  '-f',
  '--file',
  '--max-depth',
  '--max-columns',
]);
/** The repositories Gortex tracks, from its global config: its index lives outside the worktree. */
function trackedRepos() {
  try {
    const config = readFileSync(join(homedir(), '.gortex', 'config.yaml'), 'utf8');
    return new Set([...config.matchAll(/^\s+(?:-\s+)?path:\s*(.+?)\s*$/gm)].map((m) => m[1].replace(/^(['"])(.*)\1$/, '$2')));
  } catch {
    return new Set<string>();
  }
}
/** The main checkout of the linked worktree at `root`, from its `.git` file; null for anything else. */
function mainCheckout(root: string) {
  try {
    return /^gitdir:\s*(.+)\/\.git\/worktrees\/[^/]+\s*$/.exec(readFileSync(join(root, '.git'), 'utf8'))?.[1] ?? null;
  } catch {
    return null;
  }
}
/** Does Gortex track the worktree that contains `dir`, itself or through its main checkout? The walk stops at the repository root. */
function indexedWorktree(dir: string) {
  const tracked = trackedRepos();
  if (!tracked.size) {
    return false;
  }
  let start: string;
  try {
    start = realpathSync(dir);
  } catch {
    return false;
  } // the search location cannot be resolved: availability stays unknown
  for (let root = start; ; root = dirname(root)) {
    if (tracked.has(root)) {
      return true;
    }
    if (existsSync(join(root, '.git')) || root === dirname(root)) {
      return tracked.has(mainCheckout(root) ?? '');
    } // the worktree ends here
  }
}
/** Gortex tools and commands that look code up; its edit, memory and admin ones are not searches. */
const gortexTool = /gortex_+(?:explore|search|relations|trace|analyze)$/i;
const gortexCommand =
  /(?:^|[;&|(\s'"`])gortex\s+(?:call\s+)?(?:explore|search|relations|query|node|trace|flow|analyze|affected|files|context)\b|gortex_+(?:explore|search|relations|trace|analyze)\s*\(/;
/**
 * Is `cmd` a symbol-shaped rg/grep search? Null if not; else whether the directory it searched from (the tool's workdir,
 * then a leading `cd`, relative to the session cwd) sat in a worktree Gortex tracked when parsed.
 */
function symbolSearch(cmd: string, cwd: string | null, workdir?: string | null): { indexed: boolean } | null {
  let indexed = false;
  const dir = workdir?.replace(/^~(?=\/|$)/, homedir());
  const base = searchBase(dir, cwd);
  if (base) {
    const cd = cmd.match(/^\s*cd\s+("[^"]+"|'[^']+'|\S+)\s*(?:&&|;)/);
    const rel = cd?.[1]?.replace(/^['"]|['"]$/g, '').replace(/^~(?=\/|$)/, homedir()) || '.';
    indexed = indexedWorktree(resolve(base, rel));
  }
  const decl = '(?:(?:export\\s+)?(?:async\\s+)?(?:function|class|def|interface|type|const|let|var|func|fn)\\s+)?';
  const ident = decl + '[A-Za-z_$][A-Za-z0-9_$]*',
    symbol = new RegExp('^' + ident + '(?:\\|' + ident + ')*$');
  const shape = /[a-z][A-Z]|[A-Z][a-z]+[A-Z]|[A-Za-z]_[A-Za-z]|^(?:function|class|def|interface|type|func|fn)\s/;
  function search(argv: string[]) {
    while (argv.length && (['rtk', 'command', 'sudo', 'git'].includes(argv[0]) || argv[0].includes('='))) {
      argv.shift();
    }
    if (!['rg', 'grep', 'egrep'].includes(basename(argv.shift() || ''))) {
      return false;
    }
    const pats = [];
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '-e' || a === '--regexp') {
        pats.push(argv[++i] || '');
        continue;
      }
      if (a.startsWith('--regexp=')) {
        pats.push(a.slice(9));
        continue;
      }
      if (valueFlags.has(a)) {
        i++;
        continue;
      }
      if (a.startsWith('-')) {
        continue;
      }
      if (!pats.length) {
        pats.push(a);
      }
      break;
    }
    return pats.some((p) => symbol.test(p) && shape.test(p));
  }
  return shellWords(cmd.replaceAll('\\b', ''), true).some(search) ? { indexed } : null;
}
export function shellWords(cmd: string, splitCommands: boolean) {
  const commands: string[][] = [[]];
  let word = '',
    quote = '',
    escaped = false;
  for (const ch of cmd) {
    if (escaped) {
      word += escapedCharacter(quote, ch);
      escaped = false;
    } else if (ch === '\\' && quote !== "'") {
      escaped = true;
    } else if (quote) {
      if (ch === quote) {
        quote = '';
      } else {
        word += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch) || (splitCommands && /[;&|()<>]/.test(ch))) {
      if (word) {
        required(commands.at(-1)).push(word);
        word = '';
      }
      if (!/\s/.test(ch)) {
        commands.push([]);
      }
    } else {
      word += ch;
    }
  }
  if (quote || escaped) {
    return [];
  }
  if (word) {
    required(commands.at(-1)).push(word);
  }
  return commands;
}
/**
 * What a native tool call means, whatever the Agent calls it. Each adapter translates its own tool names and arguments into
 * these events; the shared code derives skills, searches, Team markers, Tasks and Runs from them only.
 */
export type ToolEvent =
  | { kind: 'skill'; name: string }
  | { kind: 'read'; name: string; path: string; partial: boolean }
  | { kind: 'search'; mode: 'gortex' | 'grep' | 'find' }
  | { kind: 'command'; command: string; workdir: string | null; text: string | null }
  /** What a tool returned (or any later record of it): Team markers in it name Runs. */
  | { kind: 'result'; text: string }
  /** A Run the Agent's own receipt confirmed it created. */
  | { kind: 'run'; id: string };

/**
 * The events most tool calls carry: a read, a search tool, `activate_skill`, the command line and its working directory.
 * `scan` also finds skills named by a SKILL.md path or `orca skills get` anywhere in the arguments.
 */
export function standardTools(name: string, args: unknown, scan = true): ToolEvent[] {
  const a = object(typeof args === 'string' ? json(args) : args),
    events: ToolEvent[] = [];
  if (gortexTool.test(name)) {
    events.push({ kind: 'search', mode: 'gortex' });
  } else if (/gortex_+read$/i.test(name)) {
    events.push({ kind: 'read', name, path: text(object(a.target).file), partial: true });
  } else if (/^(read|view|read_file)$/i.test(name)) {
    events.push({
      kind: 'read',
      name,
      path: text(a.file_path) || text(a.path),
      partial: ['limit', 'offset', 'start_line', 'end_line', 'view_range', 'line_range'].some((k) => a[k]),
    });
  } else if (/^(grep|glob|find_files|search_files|agentgrep)$/i.test(name)) {
    events.push({ kind: 'search', mode: /glob|find/i.test(name) ? 'find' : 'grep' });
  }
  if (name === 'activate_skill' && typeof a.name === 'string') {
    events.push({ kind: 'skill', name: a.name });
  } else if (scan) {
    const raw = typeof args === 'string' ? args : JSON.stringify(args);
    for (const re of [/\/skills\/([\w.-]+)\/SKILL\.md/g, /orca skills get ([\w.-]+)/g]) {
      for (const m of raw.matchAll(re)) {
        events.push({ kind: 'skill', name: m[1] });
      }
    }
  }
  events.push({
    kind: 'command',
    command: command(args),
    workdir: typeof a.workdir === 'string' ? a.workdir : null,
    text: typeof args === 'string' ? args : null,
  });
  return events;
}
/** Records the events of one tool call, or of what it returned, in a Session. */
export function applyTool(s: Session, events: ToolEvent[], ts: Time) {
  recordEvents(events, s, ts);
  const commandEvent = events.find((e) => e.kind === 'command');
  const named = events.find((e) => e.kind === 'search' || e.kind === 'read');
  // Only a tool call has more to record: a batch of skills, results and receipts is done.
  if (!commandEvent && !named) {
    return;
  }
  const cmd = commandEvent?.command ?? '';
  discussionRead(s, events, cmd);
  s.tool_count = (s.tool_count || 0) + 1;
  recordSearch(s, ts, named, cmd, commandEvent);
  commandRuns(commandEvent, cmd, s, ts);
}
// bin/team runs the orca commands itself, so the coordinator's own command lines carry no `--run`.
// It prints a marker line per Run-scoped step, `{"team":"start","run":"run_…",…}`, which counts only in a
// tool result of a session that called `team init|task|dispatch|start|review|fix|rereview|solo`, on its own line (escaped inside JSONL).
const teamCallers = new WeakSet<Session>();
const teamCall = /(?:^|[\s;&|('"`/])team\s+(?:init|task|dispatch|start|review|fix|rereview|solo)\b/;
const teamMarker = /(?:\\n|\\r|^|")\{(\\*)"team\1":\1"(?:init|task|dispatch|start)\1",\1"run\1":\1"(run_[0-9a-z]+)\1"/g;
function commandRuns(
  commandEvent: { kind: 'command'; command: string; workdir: string | null; text: string | null } | undefined,
  cmd: string,
  s: Session,
  ts: Time,
) {
  const text = commandEvent?.text ?? null;
  if (teamCall.test(cmd) || (text !== null && teamCall.test(text))) {
    teamCallers.add(s);
  }
  for (const m of cmd.matchAll(
    /(?:^|[;&|(\n]|\bsh\s+-l?c\s+['"])\s*(?:rtk\s+(?:proxy\s+)?)?orca\s+orchestration\s+(worker-start|task-create|dispatch|run-use)\b(?![^;&|\n]*--help)/g,
  )) {
    s.dispatcher = true;
    const flag = m[1] === 'run-use' ? '--id' : '--run';
    const tail = cmd.slice(m.index + m[0].length).split(/[;\n]/, 1)[0];
    const argv = shellWords(tail, false)[0] || [];
    for (const [i, arg] of argv.entries()) {
      const run = runArgument(arg, flag, argv, i);
      if (run && /^run_[0-9a-z]+$/.test(run) && s.runs?.at(-1)?.[0] !== run) {
        (s.runs ??= []).push([run, ts]);
      }
    }
  }
}

function runArgument(arg: string, flag: string, argv: string[], i: number) {
  if (arg === flag) {
    return argv[i + 1];
  }
  if (arg.startsWith(flag + '=')) {
    return arg.slice(flag.length + 1);
  }
  return '';
}

function recordSearch(
  s: Session,
  ts: Time,
  named: { kind: 'read'; name: string; path: string; partial: boolean } | { kind: 'search'; mode: 'gortex' | 'grep' | 'find' } | undefined,
  cmd: string,
  commandEvent: { kind: 'command'; command: string; workdir: string | null; text: string | null } | undefined,
) {
  const search = (k: string) => (s.search ??= []).push([k, ts]);
  if ((named?.kind === 'search' && named.mode === 'gortex') || gortexCommand.test(cmd)) {
    search('gortex');
  } else if (named?.kind === 'read') {
    search(named.partial ? 'read_part' : 'read_full');
  } else if (named?.kind === 'search') {
    search(named.mode);
  } else {
    for (const [kind, re] of Object.entries({
      rg: /(?:^|[;&|(\s'"`])rg\s/,
      grep: /(?:^|[;&|(\s'"`])grep\s/,
      find: /(?:^|[;&|(\s'"`])(?:find|fd)\s/,
      read_full: /(?:^|[;&(\s'"`])cat\s+[^|<>]*[\w/.]/,
      read_part: /(?:^|[;&(\s'"`])(?:head|tail|sed\s+-n)\s+[^|]*[\p{L}\p{N}_/.]+\.[\p{L}\p{N}_]+/u,
    })) {
      if (re.test(cmd)) {
        search(kind);
      }
    }
    const symbol = /(?:^|[;&|(\s'"`])(?:rg|grep)\s/.test(cmd) ? symbolSearch(cmd, s.cwd, commandEvent?.workdir ?? null) : null;
    if (symbol) {
      search('rg_symbol');
      if (symbol.indexed) {
        search('rg_symbol_indexed');
      }
    }
  }
}

function discussionRead(s: Session, events: ToolEvent[], cmd: string) {
  if ((s.tool_count || 0) < 5 && !s.discussion_read) {
    const read = events.find((e) => e.kind === 'read' && e.name === 'Read'),
      m = read?.kind === 'read' && roleFile.exec(read.path);
    s.discussion_read =
      m && ['researcher', solutionArchitect].includes(m[1] || m[2])
        ? m[1] || m[2]
        : cmd.match(/\b(?:cat|sed|head)\b[^;&|\n]*\b(?:roles\/|skills\/)(researcher|solution-architect)(?:\.md|\/SKILL\.md)/i)?.[1]?.toLowerCase() || null;
  }
}

function recordEvents(events: ToolEvent[], s: Session, ts: Time) {
  for (const e of events) {
    if (e.kind === 'skill') {
      s.skills.push([e.name, ts]);
    } else if (e.kind === 'result') {
      teamRuns(s, e.text, ts);
    } else if (e.kind === 'run') {
      s.dispatcher = true;
      if (s.runs?.at(-1)?.[0] !== e.id) {
        (s.runs ??= []).push([e.id, ts]);
      }
    }
  }
}

function teamRuns(s: Session, raw: string, ts: Time) {
  if (!teamCallers.has(s) || !raw.includes('team')) {
    return;
  }
  for (const m of raw.matchAll(teamMarker)) {
    s.dispatcher = true;
    if (s.runs?.at(-1)?.[0] !== m[2]) {
      (s.runs ??= []).push([m[2], ts]);
    }
  }
}
export function tasks(s: Session, txt: string, ts: Time) {
  for (const m of txt.matchAll(/Your task ID is:\s*(task_[0-9a-f]+)/g)) {
    if (s.tasks.at(-1)?.[0] !== m[1]) {
      s.tasks.push([m[1], ts]);
    }
  }
}
export function hook(s: Session, txt: string, ts: Time) {
  const head = (txt || '').slice(0, 200);
  if (head.includes('PONYTAIL MODE ACTIVE')) {
    const hooks = (s.hooks ??= {});
    if (!Object.hasOwn(hooks, 'ponytail')) {
      hooks.ponytail = [ts, head.match(/level:\s*([\w-]+)/)?.[1] || ''];
    }
  }
}
export function finish(s: Session, first: string) {
  s.preview = Array.from(first.replace(/\s+/g, ' ').trim()).slice(0, 160).join('');
  const line = first.match(/^\s*role\s*:\s*(.+)$/im)?.[1] || '';
  const m = roleFile.exec(line);
  s.role_line = m ? role(m[1] || m[2] || m[3]) || m[1] || m[2] || m[3] : role(line.match(/^\s*([a-z][\w+-]*)/i)?.[1]?.toLowerCase() || '');
  s.discussion = discussion(s, first.slice(0, 400));
  const tid = first.match(/Your task ID is:\s*(task_[0-9a-f]+)/)?.[1];
  if (tid && !s.tasks.some((x) => x[0] === tid)) {
    s.tasks.unshift([tid, s.start]);
  }
  return s;
}
export function bounds(s: Session, ts: Time) {
  if (ts) {
    s.start = Math.min(s.start ?? ts, ts);
    s.end = Math.max(s.end ?? ts, ts);
  }
}
export function branch(s: Session, ts: Time, cwd: string | null | undefined, branch: string | null | undefined, source = 'message_context'): Context {
  const prev = s.branch_segments?.at(-1);
  const moved = !!cwd && cwd !== prev?.cwd;
  const ctx = {
    cwd: cwd || prev?.cwd || null,
    branch: branch ?? (moved ? null : (prev?.branch ?? null)),
    branch_source: branchSource(branch, source, moved, prev),
  };
  if (!sameContext(prev, ctx)) {
    (s.branch_segments ??= []).push({ ...ctx, at: ts });
  }
  return ctx;
}

function branchSource(branch: string | null | undefined, source: string, moved: boolean, prev: (Context & { at: Time }) | undefined) {
  if (branch !== null && branch !== undefined) {
    return source;
  }
  if (moved) {
    return 'unavailable';
  }
  return prev?.branch_source || 'unavailable';
}

function discussion(s: Session, head: string) {
  if (s.subagent || s.title?.startsWith('Subagent:')) {
    return null;
  }
  if (/\blàm\s+researcher\b|\b(?:act|work)\s+as\s+(?:the\s+)?researcher\b|^\s*role\s*:\s*research(er)?\b/im.test(head)) {
    return 'researcher';
  }
  if (
    /\blàm\s+(?:solution\s+architect(?:ure)?|SA)\b|\b(?:act|work)\s+as\s+(?:the\s+)?solution\s+architect\b|^\s*role\s*:\s*solution\s+architect(?:ure)?\b/im.test(
      head,
    )
  ) {
    return solutionArchitect;
  }
  return s.discussion_read || null;
}

function searchBase(dir: string | undefined, cwd: string | null) {
  if (!dir) {
    return cwd;
  }
  if (isAbsolute(dir)) {
    return dir;
  }
  return cwd ? resolve(cwd, dir) : null;
}

function escapedCharacter(quote: string, ch: string) {
  return quote && ch !== quote && ch !== '\\' ? '\\' + ch : ch;
}

function sameContext(previous: Context | undefined, current: Context) {
  return previous !== undefined && previous.cwd === current.cwd && previous.branch === current.branch && previous.branch_source === current.branch_source;
}
