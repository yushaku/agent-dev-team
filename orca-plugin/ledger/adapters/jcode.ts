import type { TranscriptMessage, TranscriptParts, Transcript } from './transcript.ts';
import { object, objects, parse } from '../json.ts';
import { transcript } from './transcript.ts';
import type { AgentAdapter } from '../adapter.ts';
import { readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { union } from '../replay.ts';
import { type Session, type TextPart, type Time, applyTool, bounds, finish, newSession, span, standardTools, tasks, tsOf } from '../session.ts';

const tool = (s: Session, name: string, args: unknown, ts: Time) => {
  applyTool(s, standardTools(name, args), ts);
};

export const jcode: AgentAdapter = {
  kind: 'jcode',
  id: 'jcode',
  root: '.jcode/sessions',
  capture: { strategy: 'json-whole', extension: '.json' },
  note: 'Mỗi phiên là một file JSON; token_usage của từng tin nhắn assistant (input, cache đọc, cache ghi, output). Không có effort.',
  tools: standardTools,
  parse(path, text) {
    const s = newSession('jcode', basename(path).replace(/\.jsonl?$/, ''));
    let first = '';
    const d = transcript(parse(text));
    if (!d) {
      throw new Error('Invalid Jcode session');
    }
    s.id = d.id || s.id;
    s.cwd = d.working_dir ?? null;
    s.title = d.title || '';
    s.originator = d.provider_key ?? null;
    s.subagent = !!d.parent_id;
    checkoutBranch(s);
    for (const m of d.messages || []) {
      const content = Array.isArray(m.content) ? m.content : [];
      const ts = tsOf(m.timestamp);
      bounds(s, ts);
      if (m.role === 'user') {
        const txt = content
          .filter((c: TextPart | null) => c?.type === 'text')
          .map((c: TextPart) => c.text || '')
          .join(' ');
        tasks(s, txt, ts);
        if (!first && !txt.trimStart().startsWith('<')) {
          first = txt;
        }
      } else if (m.role === 'assistant') {
        assistantMessage(m, s, ts, d, content);
      }
    }
    s.start ??= tsOf(d.created_at);
    s.end ??= tsOf(d.updated_at);
    finish(s, first);
    if (d.system_prompt?.startsWith('You are the ambient agent')) {
      s.role_line = s.discussion = null;
      s.tasks = [];
    }
    return s;
  },
  /** A whole-file session is rewritten in place: its messages merge by id, or by their content. */
  merge(old, fresh) {
    const a = object(parse(old)),
      b = object(parse(fresh));
    b.messages = union(objects(a.messages), objects(b.messages), (m: { id?: unknown }) =>
      typeof m.id === 'string' || typeof m.id === 'number' ? 'id:' + String(m.id) : JSON.stringify(m),
    );
    return JSON.stringify(b);
  },
};

function checkoutBranch(s: Session) {
  if (s.cwd) {
    try {
      let git = join(s.cwd, '.git');
      if (statSync(git).isFile()) {
        git = resolve(s.cwd, readFileSync(git, 'utf8').split('gitdir:')[1].trim());
      }
      const ref = readFileSync(join(git, 'HEAD'), 'utf8').trim();
      s.branch = ref.startsWith('ref: refs/heads/') ? ref.slice(16) : ref.slice(0, 8);
    } catch {
      /* The checkout may be gone; the session can still be counted. */
    }
  }
}

function assistantMessage(m: TranscriptMessage, s: Session, ts: Time, d: Transcript, content: TranscriptParts) {
  const u = m.token_usage;
  if (u && Object.keys(u).length) {
    s.spans.push(
      span(
        ts,
        d.model || '?',
        null,
        {
          fresh: u.input_tokens || 0,
          cacheRead: u.cache_read_input_tokens || 0,
          cacheWrite: u.cache_creation_input_tokens || 0,
          output: u.output_tokens || 0,
          reasoning: 0,
        },
        null,
        'call',
      ),
    );
  }
  for (const c of content) {
    if (c.type === 'tool_use') {
      tool(s, c.name || '', c.input || {}, ts);
    }
  }
}
