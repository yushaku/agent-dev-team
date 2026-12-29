import type { TranscriptParts, Transcript } from './transcript.ts';
import { transcript } from './transcript.ts';
import type { AgentAdapter } from '../adapter.ts';
import { basename } from 'node:path';
import {
  type Context,
  type Session,
  type Span,
  type TextPart,
  type Time,
  applyTool,
  bounds,
  branch,
  finish,
  json,
  newSession,
  span,
  standardTools,
  tasks,
  tsOf,
} from '../session.ts';
const commandCode2 = 'command-code';

const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, standardTools(name, args), ts);
};

export const commandCode: AgentAdapter = {
  kind: 'commandcode',
  id: commandCode2,
  root: '.commandcode/projects',
  capture: { strategy: 'jsonl-append', extension: '.jsonl', exclude: /\.checkpoints\.jsonl$/ },
  note: 'JSONL mỗi phiên một file trong projects/<slug>/; mỗi tin nhắn assistant có usage (inputTokens đã gồm cache đọc, cache ghi, output) là một lượt gọi, đếm theo id tin nhắn nên phần lịch sử được replay không đếm hai lần. Repo lấy từ cwd của phiên; file không ghi nhánh nên phần lớn phiên không thuộc tính theo feature.',
  tools: standardTools,
  parse(path, text) {
    const s = newSession(commandCode2, basename(path).replace(/\.jsonl?$/, ''));
    let first = '',
      ctx: Context = { cwd: null, branch: null };
    const records = new Map<string, Span>();
    for (const line of text.split('\n')) {
      const d = transcript(json(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp),
        t = d.type;
      if (t === 'session') {
        s.id = d.id || s.id;
        s.cwd = d.cwd ?? null;
        s.originator ??= commandCode2;
        ctx = branch(s, ts, s.cwd, null, 'session');
        continue;
      }
      if (t !== 'message') {
        continue;
      }
      bounds(s, ts);
      s.cwd ||= d.cwd ?? null;
      const m = d.message || {},
        content = Array.isArray(m.content) ? m.content : [],
        txt = content
          .filter((c: TextPart) => c.type === 'text')
          .map((c: TextPart) => c.text || '')
          .join(' ');
      if (m.role === 'user') {
        if (!first && !txt.trimStart().startsWith('<')) {
          first = txt;
        }
        tasks(s, txt, ts);
        if (content.some((c: { type?: string }) => c.type === 'tool_result')) {
          applyTool(s, [{ kind: 'result', text: line }], ts);
        }
      } else if (m.role === 'assistant') {
        assistantMessage(d, s, records, ts, ctx, content);
      }
    }
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  },
};

function assistantMessage(d: Transcript, s: Session, records: Map<string, Span>, ts: Time, ctx: Context, content: TranscriptParts) {
  const u = d.usage;
  if (u) {
    const cr = u.cacheReadTokens || 0;
    const mid = s.id + ':' + String(d.id);
    if (!records.has(mid)) {
      records.set(
        mid,
        span(
          ts,
          d.model || '?',
          null,
          {
            fresh: Math.max(0, (u.inputTokens || 0) - cr),
            cacheRead: cr,
            cacheWrite: u.cacheWriteTokens || 0,
            output: u.outputTokens || 0,
            reasoning: 0,
          },
          mid,
          'call',
          ctx,
        ),
      );
    }
  }
  for (const c of content) {
    if (c.type === 'tool_use') {
      tool(s, c.name || '', c.input || {}, ts);
    }
  }
}
