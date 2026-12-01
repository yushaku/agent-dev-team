import type { TranscriptMessage, TranscriptContent, Transcript } from './transcript.ts';
import { object, text } from '../json.ts';
import { transcript } from './transcript.ts';
import { env as processEnv } from '../config.ts';
import type { AgentAdapter } from '../adapter.ts';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import {
  type Session,
  type Span,
  type Time,
  type ToolEvent,
  type TextPart,
  applyTool,
  bounds,
  branch,
  finish,
  hook,
  json,
  newSession,
  span,
  standardTools,
  tasks,
  tsOf,
  type Context,
} from '../session.ts';

/** Claude names its skill tool `Skill`, and only its Read and Bash calls can name a skill by path. */
const tools = (name: string, args: unknown): ToolEvent[] => {
  const a = object(typeof args === 'string' ? json(args) : args);
  const skill = (text(a.skill) || text(a.name) || text(a.command))
    .split(':')
    .pop()
    ?.replace(/^[/ ]+|[/ ]+$/g, '');
  const events = standardTools(name, args, ['Read', 'Bash'].includes(name));
  return name === 'Skill' && skill ? [{ kind: 'skill', name: skill }, ...events] : events;
};
const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, tools(name, args), ts);
};

export const claude: AgentAdapter = {
  kind: 'claude',
  id: 'claude',
  colour: 'var(--mauve)',
  root: '.claude/projects',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'Mỗi dòng assistant có message.usage (input, cache đọc, cache ghi, output, thinking); cùng message.id lặp lại theo từng khối nội dung nên chỉ đếm một lần, kể cả giữa các file. Gồm cả file subagent.',
  tools,
  parse(path, text) {
    const s: Session = { ...newSession('claude', basename(path).replace(/\.jsonl?$/, '')), sid: null };
    s.subagent = path.includes('/subagents/');
    let first = '';
    const records = new Map<string, Span>();
    for (const line of text.split('\n')) {
      const d = transcript(json(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp),
        t = d.type;
      if (d.attachment?.type === 'hook_success') {
        hook(s, d.attachment.content || '', ts);
        continue;
      }
      if (!/"type":"(?:user|assistant)"/.test(line) || !['user', 'assistant'].includes(t || '')) {
        continue;
      }
      const ctx = sessionContext(s, ts, d);
      const m = d.message || {},
        content = m.content;
      if (t === 'user') {
        first = userMessage(content, first, d, s, ts, line);
      } else {
        assistantMessage(m, records, ts, d, ctx, content, s);
      }
    }
    s.id = s.subagent ? (s.sid || '?') + ':' + s.id : s.sid || s.id;
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  },
  /** A file the replay finds without a session id takes the one of its previous generation. */
  inherits: (s) => !s.sid,
};

function sessionContext(s: Session, ts: Time, d: Transcript) {
  bounds(s, ts);
  s.sid ||= d.sessionId ?? null;
  s.cwd ||= d.cwd ?? null;
  s.branch ||= d.gitBranch ?? null;
  s.originator ||= d.entrypoint ?? null;
  const ctx = branch(s, ts, d.cwd, d.gitBranch);
  return ctx;
}

function assistantMessage(
  m: TranscriptMessage,
  records: Map<string, Span>,
  ts: Time,
  d: Transcript,
  ctx: Context,
  content: TranscriptContent | undefined,
  s: Session,
) {
  const u = m.usage;
  if (u && m.id && m.model && m.model !== '<synthetic>') {
    records.set(
      m.id,
      span(
        ts,
        m.model,
        d.effort || d.perTurnEffort || null,
        {
          fresh: u.input_tokens || 0,
          cacheRead: u.cache_read_input_tokens || 0,
          cacheWrite: u.cache_creation_input_tokens || 0,
          output: u.output_tokens || 0,
          reasoning: u.output_tokens_details?.thinking_tokens || 0,
        },
        m.id,
        'call',
        ctx,
      ),
    );
  }
  if (Array.isArray(content)) {
    for (const c of content) {
      if (c.type === 'tool_use') {
        tool(s, c.name || '', c.input || {}, ts);
      }
    }
  }
}

function userMessage(content: TranscriptContent | undefined, first: string, d: Transcript, s: Session, ts: Time, line: string) {
  const txt =
    typeof content === 'string'
      ? content
      : (content || [])
          .filter((c: TextPart | null) => c?.type === 'text')
          .map((c: TextPart) => c.text || '')
          .join(' ');
  if (!first && !d.isMeta && !txt.trimStart().startsWith('<')) {
    first = txt;
  }
  tasks(s, txt, ts);
  if (Array.isArray(content) && content.some((c: { type?: string }) => c.type === 'tool_result')) {
    applyTool(s, [{ kind: 'result', text: line }], ts);
  }
  for (const [, raw] of txt.matchAll(/<command-name>\/([^<\s]+)<\/command-name>/g)) {
    const name = raw.split(':').at(-1) || '';
    if (
      raw.includes(':') ||
      [processEnv.AGENT_SKILLS_DIR || join(homedir(), '.agents/skills'), join(homedir(), '.claude/skills')].some((dir) => existsSync(join(dir, name)))
    ) {
      applyTool(s, [{ kind: 'skill', name }], ts);
    }
  }
  return first;
}
