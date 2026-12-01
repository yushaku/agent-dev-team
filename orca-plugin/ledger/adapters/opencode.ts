import { array, fields, number, string, unknown } from '../json.ts';
import type { AgentAdapter } from '../adapter.ts';
import { type Session, type TextPart, type Time, type ToolEvent, applyTool, bounds, finish, json, newSession, span, standardTools, tasks } from '../session.ts';

type OpenCodeSession = {
  id: string;
  parent_id?: string | null;
  directory?: string | null;
  title?: string | null;
  agent?: string | null;
  model?: string | null;
  time_created: number;
  time_updated?: number | null;
  tokens_input?: number | null;
  tokens_output?: number | null;
  tokens_reasoning?: number | null;
  tokens_cache_read?: number | null;
  tokens_cache_write?: number | null;
};
/** An OpenCode `session_message` or `session_part` row: `data` is the JSON body. */
type OpenCodeRow = { id?: string; message_id?: string; type: string; seq?: number; ordinal?: number; time_created: number; data: string };
/** OpenCode's usage buckets, named; `output` excludes reasoning. */
type Usage = { fresh: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number };
const usageKeys = ['fresh', 'cacheRead', 'cacheWrite', 'output', 'reasoning'] as const;
const zero = (): Usage => ({ fresh: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 });
type OpenCodeModel = { id?: string; providerID?: string; variant?: string };
const readModel = fields({ id: string, providerID: string, variant: string });
const time = fields({ completed: number, created: number });
const readPart = fields({
  type: string,
  name: string,
  time,
  state: fields({ input: unknown, status: string, output: string, content: array(fields({ text: string })) }),
});
const readMessage = fields({
  time,
  text: string,
  model: readModel,
  tokens: fields({ input: number, output: number, reasoning: number, cache: fields({ read: number, write: number }) }),
});
const modelName = (m: OpenCodeModel | null | undefined) => {
  if (m?.id) {
    if (m.providerID) {
      return m.providerID + '/' + m.id;
    }
    return m.id;
  }
  return null;
};
/** OpenCode 2 names a skill in `input.id` (older builds used `input.name`) of its `skill` tool. */
const tools = (name: string, args: unknown): ToolEvent[] => {
  const input = args as { name?: unknown; id?: unknown };
  const skill = input.name ?? input.id;
  return name === 'skill' && typeof skill === 'string' ? [{ kind: 'skill', name: skill }, ...standardTools(name, args)] : standardTools(name, args);
};
const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, tools(name, args), ts);
};
/**
 * One session from OpenCode's SQLite tables. Each assistant message is a call. OpenCode stores input without cache and
 * output without reasoning, so reasoning is added to output (as Claude and Codex report it). Usage the messages do not
 * account for (session totals minus their sum, such as title generation) is one more call at the session start.
 */
function parseOpenCode(r: OpenCodeSession, messages: OpenCodeRow[], parts: OpenCodeRow[]) {
  const s = newSession('opencode', r.id);
  const sec = (ms: number | null | undefined): Time => (ms ? ms / 1000 : null);
  s.sid = r.id;
  s.title = r.title || '';
  s.cwd = r.directory || null;
  s.subagent = !!r.parent_id;
  s.originator = 'opencode' + (r.agent ? ':' + r.agent : '');
  bounds(s, sec(r.time_created));
  bounds(s, sec(r.time_updated));
  const byMessage = new Map<string, OpenCodeRow[]>();
  for (const p of parts) {
    const list = byMessage.get(p.message_id || '');
    if (list) {
      list.push(p);
    } else {
      byMessage.set(p.message_id || '', [p]);
    }
  }
  let first = '';
  // OpenCode's own accounting: `output` here excludes reasoning, which the Span adds back into its `output`.
  const sum = zero();
  for (const m of [...messages].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    const d = readMessage(json(m.data)) || {};
    const ts = sec(d.time?.completed ?? d.time?.created ?? m.time_created);
    bounds(s, ts);
    if (m.type === 'user') {
      const txt = typeof d.text === 'string' ? d.text : '';
      tasks(s, txt, ts);
      if (!first && !txt.trimStart().startsWith('<')) {
        first = txt;
      }
    } else if (m.type === 'assistant') {
      assistantUsage(d, sum, s, ts, m);
    }
    messageTools(byMessage, m, sec, s);
  }
  residualUsage(r, sum, s);
  delete s.tool_count;
  s.discussion_read ??= null;
  return finish(s, first);
}

export const opencode: AgentAdapter = {
  kind: 'opencode',
  id: 'opencode',
  colour: 'var(--blue)',
  root: '.local/share/opencode/opencode.db',
  capture: {
    strategy: 'sqlite-tables',
    tables: [
      { name: 'session_v2', full: true },
      // Rows are updated in place (an assistant message gets its tokens when it completes, a tool part its result): a session whose row count or latest time_updated changed is rescanned.
      {
        name: 'session_message',
        fingerprint: { sql: 'SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_message GROUP BY session_id', keyed: 'table' },
      },
      {
        name: 'session_part',
        where: "type='tool'",
        fingerprint: {
          sql: "SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_part WHERE type='tool' GROUP BY session_id",
          keyed: 'table',
        },
      },
    ],
  },
  note: 'SQLite đọc chỉ (schema session_v2): mỗi tin nhắn assistant trong session_message là một lượt gọi (input không gồm cache, cache đọc, cache ghi, output; reasoning cộng vào output). Phần chênh giữa tổng của session_v2 và tổng các tin nhắn (vd. lượt đặt tiêu đề) thành một lượt gọi lúc bắt đầu phiên. Tool lấy từ session_part loại tool.',
  tools,
  rows: {
    head: ['session_v2'],
    children: ['session_message', 'session_part'],
    parse(rows) {
      // Rows are updated in place and may come back under a new rowid: keep the newest copy of each key.
      let session: OpenCodeSession | undefined;
      const messages = new Map<string, OpenCodeRow & { time_updated?: number }>(),
        parts = new Map<string, OpenCodeRow & { time_updated?: number }>();
      for (const { table, row } of rows) {
        const r = row as OpenCodeRow & { time_updated?: number } & OpenCodeSession;
        if (table === 'session_v2') {
          if (!session || (r.time_updated ?? 0) >= (session.time_updated ?? 0)) {
            session = r;
          }
          continue;
        }
        const map = table === 'session_message' ? messages : parts,
          key = table === 'session_message' ? r.id : String(r.message_id) + '/' + String(r.ordinal),
          old = map.get(key);
        if (!old || (r.time_updated ?? 0) >= (old.time_updated ?? 0)) {
          map.set(key, r);
        }
      }
      if (!session || !Number.isFinite(session.time_created)) {
        return null;
      }
      return parseOpenCode(session, [...messages.values()], [...parts.values()]);
    },
  },
};

function residualUsage(r: OpenCodeSession, sum: Usage, s: Session) {
  const total: Usage = {
    fresh: r.tokens_input || 0,
    cacheRead: r.tokens_cache_read || 0,
    cacheWrite: r.tokens_cache_write || 0,
    output: r.tokens_output || 0,
    reasoning: r.tokens_reasoning || 0,
  };
  const rest = zero();
  for (const k of usageKeys) {
    rest[k] = Math.max(0, total[k] - sum[k]);
  }
  if (usageKeys.some((k) => rest[k] > 0)) {
    const model = readModel(json(r.model));
    s.spans.unshift(span(s.start, modelName(model) || '?', null, { ...rest, output: rest.output + rest.reasoning }, 'oc:' + r.id + ':rest', 'residual'));
  }
}

function messageTools(byMessage: Map<string, OpenCodeRow[]>, m: OpenCodeRow, sec: (ms: number | null | undefined) => Time, s: Session) {
  for (const p of (byMessage.get(m.id || '') || []).sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))) {
    const c = readPart(json(p.data));
    if (c?.type !== 'tool' || !c.name) {
      continue;
    }
    const input = c.state?.input || {},
      at = sec(c.time?.completed ?? c.time?.created ?? p.time_created);
    tool(s, c.name, input, at);
    const out = c.state?.status === 'completed' ? (c.state.output ?? (c.state.content || []).map((x: TextPart) => x.text || '').join('\n')) : '';
    if (typeof out === 'string' && out) {
      applyTool(s, [{ kind: 'result', text: JSON.stringify(out) }], at);
    }
  }
}

function assistantUsage(
  d: {
    time?: { completed?: number | undefined; created?: number | undefined } | undefined;
    text?: string | undefined;
    model?: { id?: string | undefined; providerID?: string | undefined; variant?: string | undefined } | undefined;
    tokens?:
      | {
          input?: number | undefined;
          output?: number | undefined;
          reasoning?: number | undefined;
          cache?: { read?: number | undefined; write?: number | undefined } | undefined;
        }
      | undefined;
  },
  sum: Usage,
  s: Session,
  ts: Time,
  m: OpenCodeRow,
) {
  const t = d.tokens || {},
    u: Usage = { fresh: t.input || 0, cacheRead: t.cache?.read || 0, cacheWrite: t.cache?.write || 0, output: t.output || 0, reasoning: t.reasoning || 0 };
  for (const k of usageKeys) {
    sum[k] += u[k];
  }
  if (usageKeys.some((k) => u[k] > 0)) {
    const variant = d.model?.variant;
    s.spans.push(
      span(
        ts,
        modelName(d.model) || '?',
        variant && variant !== 'default' ? variant : null,
        { ...u, output: u.output + u.reasoning },
        'oc:' + String(m.id),
        'call',
      ),
    );
  }
}
