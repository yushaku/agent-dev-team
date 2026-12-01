import type { TranscriptMessage, TranscriptUsage, TranscriptParts, Transcript } from './transcript.ts';
import { object } from '../json.ts';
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
  command,
  finish,
  json,
  newSession,
  span,
  shellWords,
  standardTools,
  tasks,
  tsOf,
} from '../session.ts';

const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, standardTools(name, args), ts);
};

export const pi: AgentAdapter = {
  kind: 'pi',
  id: 'pi',
  root: '.pi/agent/sessions',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'JSONL: cộng input, cacheRead, cacheWrite và output của assistant, usage, compaction và branch_summary trên mọi nhánh lịch sử; reasoning nằm trong output. ID và thời điểm bản ghi chống đếm trùng khi fork/replay. Model giữ provider; Run lấy từ lệnh điều phối và biên nhận tạo Run thành công.',
  tools: standardTools,
  parse(path, text) {
    const s = newSession('pi', basename(path).replace(/\.jsonl?$/, ''));
    let first = '',
      ctx: Context = { cwd: null, branch: null };
    const turn: (string | null)[] = [null, null];
    const records = new Map<string, Span>();
    // A Run counts when its `orca orchestration run-create` call (also nested in a tool result) came back with a receipt.
    const piRunCreates = new Set<string>();
    const createsRun = (args: unknown) =>
      shellWords(command(args), true).some(
        (argv) =>
          argv.some((word, i) => basename(word) === 'orca' && argv[i + 1] === 'orchestration' && argv[i + 2] === 'run-create') && !argv.includes('--help'),
      );
    for (const line of text.split('\n')) {
      const d = transcript(json(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp),
        t = d.type;
      bounds(s, ts);
      ctx = sessionContext(t, s, d, ctx, ts, turn);
      const m = d.message || {},
        content = Array.isArray(m.content) ? m.content : [],
        txt =
          typeof m.content === 'string'
            ? m.content
            : content
                .filter((c: TextPart) => c.type === 'text')
                .map((c: TextPart) => c.text || '')
                .join('\n');
      if (t === 'message' && m.role === 'user') {
        if (!first) {
          first = txt;
        }
        tasks(s, txt, ts);
      }
      assistantTools(t, m, content, s, ts, createsRun, piRunCreates);
      if (t === 'message' && m.role === 'toolResult') {
        toolResult(piRunCreates, m, s, ts, createsRun, line, txt);
      }
      const usage = messageUsage(t, m, d);
      if (usage) {
        recordUsage(m, d, s, records, ts, turn, usage, ctx);
      }
    }
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  },
  /** A session file without its header takes the session id of its previous generation. */
  inherits: (s, path, text) => s.id === basename(path, '.jsonl') && !/"type"\s*:\s*"session"/.test(text),
};

function messageUsage(t: string | undefined, m: TranscriptMessage, d: Transcript) {
  if (t === 'message' && m.role === 'assistant') {
    return m.usage;
  }
  if (['usage', 'compaction', 'branch_summary'].includes(t || '')) {
    return d.usage;
  }
  return null;
}

function recordUsage(
  m: TranscriptMessage,
  d: Transcript,
  s: Session,
  records: Map<string, Span>,
  ts: Time,
  turn: (string | null)[],
  usage: TranscriptUsage,
  ctx: Context,
) {
  const provider = m.provider || d.provider,
    model = m.model || d.model,
    key = 'pi:' + (d.id ? d.id + ':' + String(d.timestamp) : s.id + ':' + String(d.timestamp));
  records.set(
    key,
    span(
      ts,
      usageModel(model, provider, turn),
      m.thinkingLevel ?? turn[1],
      {
        fresh: usage.input || 0,
        cacheRead: usage.cacheRead || 0,
        cacheWrite: usage.cacheWrite || 0,
        output: usage.output || 0,
        reasoning: usage.reasoning || 0,
      },
      key,
      'call',
      ctx,
    ),
  );
}

function usageModel(model: string | undefined, provider: string | undefined, turn: (string | null)[]): string {
  if (model) {
    if (provider) {
      return provider + '/' + model;
    }
    return model;
  }
  return turn[0] || '?';
}

function toolResult(piRunCreates: Set<string>, m: TranscriptMessage, s: Session, ts: Time, createsRun: (args: unknown) => boolean, line: string, txt: string) {
  let created = piRunCreates.delete(m.toolCallId || '');
  const nested = m.nestedCalls?.calls || m.details?.calls || [];
  for (const c of nested) {
    const args = c.arguments || json(c.args) || {};
    tool(s, c.name || '', args, ts);
    if (c.status === 'ok' && createsRun(args)) {
      created = true;
    }
  }
  if (!m.isError) {
    applyTool(s, [{ kind: 'result', text: line }], ts);
  }
  if (created && !m.isError) {
    for (const line of txt.split('\n')) {
      const receipt = object(json(line)),
        run = receipt.ok === true ? object(receipt.result).runId || object(object(receipt.result).run).id : null;
      if (typeof run === 'string' && /^run_[0-9a-z]+$/.test(run)) {
        applyTool(s, [{ kind: 'run', id: run }], ts);
      }
    }
  }
}

function assistantTools(
  t: string | undefined,
  m: TranscriptMessage,
  content: TranscriptParts,
  s: Session,
  ts: Time,
  createsRun: (args: unknown) => boolean,
  piRunCreates: Set<string>,
) {
  if (t === 'message' && m.role === 'assistant') {
    for (const c of content) {
      if (c.type === 'toolCall') {
        tool(s, c.name || '', c.arguments || {}, ts);
        if (createsRun(c.arguments)) {
          piRunCreates.add(c.id || '');
        }
      }
    }
  }
}

function sessionContext(t: string | undefined, s: Session, d: Transcript, ctx: Context, ts: Time, turn: (string | null)[]) {
  if (t === 'session') {
    s.id = d.id || s.id;
    s.cwd = d.cwd ?? null;
    ctx = branch(s, ts, s.cwd, null, 'session');
  } else if (t === 'session_info') {
    s.title = d.name || '';
  } else if (t === 'model_change') {
    turn[0] = d.provider ? d.provider + '/' + (d.modelId || '') : d.modelId || null;
  } else if (t === 'thinking_level_change') {
    turn[1] = d.thinkingLevel ?? null;
  }
  return ctx;
}
