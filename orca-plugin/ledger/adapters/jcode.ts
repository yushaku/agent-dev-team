import type { AgentAdapter } from '../adapter.ts';
import { readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { union } from '../replay.ts';
import { type Session, type TextPart, type Time, applyTool, bounds, finish, newSession, span, standardTools, tasks, tsOf } from '../session.ts';

const tool = (s: Session, name: string, args: unknown, ts: Time) => applyTool(s, standardTools(name, args), ts);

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
    const d = JSON.parse(text);
    s.id = d.id || s.id;
    s.cwd = d.working_dir ?? null;
    s.title = d.title || '';
    s.originator = d.provider_key ?? null;
    s.subagent = !!d.parent_id;
    if (s.cwd) {
      try {
        let git = join(s.cwd, '.git');
        if (statSync(git).isFile()) git = resolve(s.cwd, readFileSync(git, 'utf8').split('gitdir:')[1].trim());
        const ref = readFileSync(join(git, 'HEAD'), 'utf8').trim();
        s.branch = ref.startsWith('ref: refs/heads/') ? ref.slice(16) : ref.slice(0, 8);
      } catch {}
    }
    for (const m of d.messages || []) {
      const ts = tsOf(m.timestamp);
      bounds(s, ts);
      if (m.role === 'user') {
        const txt = (m.content || [])
          .filter((c: TextPart | null) => c?.type === 'text')
          .map((c: TextPart) => c.text || '')
          .join(' ');
        tasks(s, txt, ts);
        if (!first && !txt.trimStart().startsWith('<')) first = txt;
      } else if (m.role === 'assistant') {
        const u = m.token_usage;
        if (u && Object.keys(u).length)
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
        for (const c of m.content || []) if (c?.type === 'tool_use') tool(s, c.name, c.input || {}, ts);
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
    const a = JSON.parse(old),
      b = JSON.parse(fresh);
    b.messages = union(a.messages || [], b.messages || [], (m: { id?: unknown }) => (m.id != null ? 'id:' + m.id : JSON.stringify(m)));
    return JSON.stringify(b);
  },
};
