import type { TranscriptPayload, TranscriptUsage } from './transcript.ts';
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
  finish,
  hook,
  json,
  newSession,
  span,
  standardTools,
  tasks,
  tsOf,
} from '../session.ts';

const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, standardTools(name, args), ts);
};

export const codex: AgentAdapter = {
  kind: 'codex',
  id: 'codex',
  colour: 'var(--green)',
  root: '.codex/sessions',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'Mỗi bản ghi token_usage_record là một lượt gọi; input trừ cached_input_tokens (input của Codex đã gồm cache). Model và effort lấy từ turn_context của cùng turn.',
  tools: standardTools,
  parse(path, text) {
    const s = newSession('codex', basename(path).replace(/\.jsonl?$/, ''));
    let first = '',
      ctx: Context = { cwd: null, branch: null },
      turn: (string | null)[] = [null, null],
      lastTotal = null;
    const turns = new Map<string, [(string | null)[], Context]>(),
      counts: Span[] = [];
    for (const line of text.split('\n')) {
      if (captureResult(s, line)) {
        continue;
      }
      const d = transcript(json(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp),
        t = d.type;
      const p = d.payload || {};
      bounds(s, ts);
      if (t === 'session_meta') {
        ctx = sessionMeta(s, p, ctx, ts);
      } else if (t === 'turn_context') {
        ({ turn, ctx } = turnContext(turn, p, s, ctx, ts, turns));
      } else if (t === 'token_usage_record' || (t === 'event_msg' && p.type === 'token_count')) {
        const record = t === 'token_usage_record',
          u = record ? p.usage || {} : p.info?.last_token_usage;
        const total = totalUsage(p);
        if (!u || (!record && total === lastTotal)) {
          continue;
        }
        if (!record) {
          lastTotal = total;
        }
        recordUsage(record, turns, p, turn, ctx, u, s, counts, ts);
      } else if (t === 'response_item') {
        first = responseItem(p, s, ts, first);
      }
    }
    if (!s.spans.length) {
      s.spans = counts;
    }
    return finish(s, first);
  },
  /** A rollout without its session_meta line takes the session id of its previous generation. */
  inherits: (s, path, text) => s.id === basename(path, '.jsonl') && !/"session_meta"/.test(text),
};

function turnContext(turn: (string | null)[], p: TranscriptPayload, s: Session, ctx: Context, ts: Time, turns: Map<string, [(string | null)[], Context]>) {
  turn = [p.model ?? null, p.effort || p.reasoning_effort || null];
  s.cwd ||= p.cwd ?? null;
  ctx = branch(s, ts, p.cwd, p.git?.branch);
  if (p.turn_id) {
    turns.set(p.turn_id, [turn, ctx]);
  }
  return { turn, ctx };
}

function sessionMeta(s: Session, p: TranscriptPayload, ctx: Context, ts: Time) {
  s.id = p.id || p.session_id || s.id;
  s.cwd = p.cwd ?? null;
  s.originator = p.originator ?? null;
  if (object(object(p.source).subagent).other === 'guardian') {
    s.auxiliary = true;
  } // the structured marker, not the model name
  s.branch = p.git?.branch ?? null;
  ctx = branch(s, ts, p.cwd, s.branch, 'session');
  return ctx;
}

function recordUsage(
  record: boolean,
  turns: Map<string, [(string | null)[], Context]>,
  p: TranscriptPayload,
  turn: (string | null)[],
  ctx: Context,
  u: TranscriptUsage,
  s: Session,
  counts: Span[],
  ts: Time,
) {
  const [[model, eff], context] = (record && turns.get(p.turn_id || '')) || [turn, ctx];
  const cached = u.cached_input_tokens || 0;
  (record ? s.spans : counts).push(
    span(
      ts,
      model || '?',
      eff,
      {
        fresh: Math.max(0, (u.input_tokens || 0) - cached),
        cacheRead: cached,
        cacheWrite: u.cache_write_input_tokens || 0,
        output: u.output_tokens || 0,
        reasoning: u.reasoning_output_tokens || 0,
      },
      null,
      'call',
      context,
    ),
  );
}

function responseItem(p: TranscriptPayload, s: Session, ts: Time, first: string) {
  if (p.type === 'message' && p.role === 'developer') {
    for (const c of p.content || []) {
      hook(s, c.text || '', ts);
    }
  }
  if (p.type === 'message' && p.role === 'user') {
    const txt = (p.content || []).map((c: TextPart | null) => c?.text || '').join(' ');
    tasks(s, txt, ts);
    if (!first && !/^(<|# AGENTS.md)/.test(txt.trimStart())) {
      first = txt;
    }
  } else if (['custom_tool_call', 'function_call', 'local_shell_call'].includes(p.type || '') && p.name !== 'apply_patch') {
    tool(s, p.name || '', p.input || p.arguments || p.action || '', ts);
  }
  return first;
}

function captureResult(s: Session, line: string) {
  if (/"(custom_tool_call_output|function_call_output|reasoning|item_completed|world_state)"/.test(line.slice(0, 220))) {
    if (/"(?:custom_tool_call_output|function_call_output)"/.test(line.slice(0, 220))) {
      applyTool(s, [{ kind: 'result', text: line }], tsOf(line.match(/"timestamp":"([^"]+)"/)?.[1]));
    }
    return true;
  }
  return false;
}

function totalUsage(p: TranscriptPayload) {
  return p.info?.total_token_usage?.total_tokens ?? null;
}
