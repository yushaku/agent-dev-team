import { fields, requiredFields, number, string, unknown, object, objects, text } from '../json.ts';
import type { AgentAdapter } from '../adapter.ts';
import { type Session, type Time, applyTool, finish, json, newSession, span, standardTools } from '../session.ts';

export type HermesSession = {
  id: string;
  title?: string | null;
  cwd?: string | null;
  git_branch?: string | null;
  started_at: number;
  ended_at?: number | null;
  source?: string | null;
  model?: string | null;
  input_tokens?: number | null;
  cache_read_tokens?: number | null;
  cache_write_tokens?: number | null;
  output_tokens?: number | null;
  reasoning_tokens?: number | null;
};
/** A Hermes `messages` row, as the ledger archives it. */
export type HermesMessage = {
  id?: unknown;
  role?: string | null;
  content?: string | null;
  timestamp: number;
  tool_calls?: string | null;
  tool_name?: string | null;
  active?: number | null;
};
const sessionBase = requiredFields({ id: string, started_at: number });
const sessionExtra = fields({
  title: string,
  cwd: string,
  git_branch: string,
  ended_at: number,
  source: string,
  model: string,
  input_tokens: number,
  cache_read_tokens: number,
  cache_write_tokens: number,
  output_tokens: number,
  reasoning_tokens: number,
});
export function hermesSession(value: unknown): HermesSession | undefined {
  const base = sessionBase(value),
    extra = sessionExtra(value);
  return base && extra ? { ...base, ...extra } : undefined;
}
const messageBase = requiredFields({ timestamp: number });
const messageExtra = fields({ id: unknown, role: string, content: string, tool_calls: string, tool_name: string, active: number });
export function hermesMessage(value: unknown): HermesMessage | undefined {
  const base = messageBase(value),
    extra = messageExtra(value);
  return base && extra ? { ...base, ...extra } : undefined;
}
/** Hermes names no skill in a tool call's arguments, so none is looked for there; its `skill_view` results name them instead. */
const tools = (name: string, args: unknown) => standardTools(name, args, false);
const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, tools(name, args), ts);
};

/** One Hermes session from its `sessions` row and active `messages`: the lifetime totals are one `aggregate` Span at the session start. */
export function parseHermes(r: HermesSession, messages: HermesMessage[]) {
  const s = newSession('hermes', r.id);
  delete s.hooks;
  s.title = r.title || '';
  s.tool_count = 0;
  s.runs = [];
  s.search = [];
  s.cwd = r.cwd ?? null;
  s.branch = r.git_branch ?? null;
  s.start = r.started_at;
  s.end = r.ended_at || r.started_at;
  s.sid = r.id;
  s.originator = 'hermes:' + (r.source || '?');
  let first = '';
  for (const m of messages) {
    if (m.role === 'user') {
      let txt = (m.content || '').trimStart();
      const match = txt.match(/^\[IMPORTANT: The user has invoked the "([^"]+)" skill/);
      if (match) {
        applyTool(s, [{ kind: 'skill', name: match[1] }], m.timestamp);
        txt = txt.split('The user has provided the following instruction alongside the skill invocation:').slice(1).join('');
      }
      if (!first && !/^[<[]/.test(txt)) {
        first = txt;
      }
    } else if (m.role === 'assistant') {
      const calls = objects(json(m.tool_calls));
      if (Array.isArray(calls)) {
        for (const c of calls) {
          tool(s, text(object(c.function).name), object(c.function).arguments || '', m.timestamp);
        }
      }
    } else if (m.role === 'tool' && m.tool_name === 'skill_view') {
      const name = text(object(json(m.content)).name);
      if (name) {
        applyTool(s, [{ kind: 'skill', name }], m.timestamp);
      }
    }
  }
  delete s.tool_count;
  s.discussion_read ??= null;
  aggregateUsage(s, r);
  return finish(s, first);
}

export const hermes: AgentAdapter = {
  kind: 'hermes',
  id: 'hermes',
  colour: 'var(--peach)',
  root: '.hermes/state.db',
  capture: {
    strategy: 'sqlite-tables',
    tables: [
      { name: 'sessions', full: true },
      {
        name: 'messages',
        lookBack: 256,
        // Messages are updated in place: a session whose counts or newest rowid changed is rescanned.
        fingerprint: {
          requires: ['session_id', 'active', 'compacted'],
          sql: 'SELECT session_id,count(*) AS n,sum(active) AS active,sum(compacted) AS compacted,CAST(max(rowid) AS TEXT) AS latest FROM messages GROUP BY session_id',
        },
      },
      { name: 'system_prompts', optional: true },
      { name: 'session_model_usage', full: true, optional: true },
    ],
  },
  note: 'SQLite đọc chỉ: một hàng sessions mỗi phiên với token tổng hợp, xếp vào ngày bắt đầu phiên. Không có số lượt gọi hay context mỗi lượt, nên không phân bổ khi phiên chứa nhiều Run hoặc Task.',
  tools,
  skillRoot: { path: '.hermes/skills', label: 'Hermes' },
  rows: {
    head: ['sessions'],
    children: ['messages'],
    parse(rows) {
      let session: HermesSession | undefined;
      const messages = new Map<unknown, HermesMessage>();
      for (const { item, row } of rows) {
        if (item.startsWith('sessions/')) {
          session = hermesSession(row);
        } else {
          const message = hermesMessage(row);
          if (message) {
            messages.set(message.id ?? item, message);
          }
        }
      }
      if (!session || !Number.isFinite(session.started_at)) {
        return null;
      }
      const active = [...messages.values()].filter((r) => r.active === 1).sort((a, b) => a.timestamp - b.timestamp);
      return parseHermes(session, active);
    },
  },
};

function aggregateUsage(s: Session, r: HermesSession) {
  s.spans = [
    span(
      s.start,
      r.model || 'unknown',
      null,
      {
        fresh: r.input_tokens || 0,
        cacheRead: r.cache_read_tokens || 0,
        cacheWrite: r.cache_write_tokens || 0,
        output: r.output_tokens || 0,
        reasoning: r.reasoning_tokens || 0,
      },
      null,
      'aggregate',
    ),
  ];
}
