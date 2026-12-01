import './team-env.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessionJson } from '../session-json.ts';
import { newSession, span, type Session } from '../session.ts';

void test('cached session normalization keeps optional metadata without restoring malformed spans', () => {
  const valid: Session = {
    ...newSession('codex', 'cached'),
    title: 'A cached session',
    hooks: { ponytail: [1, 'full'] },
    spans: [span(1, 'test-model', null, { fresh: 2, cacheRead: 0, cacheWrite: 0, output: 3, reasoning: 0 }, null, 'call')],
  };
  const serialized = JSON.stringify({ ...valid, spans: [...valid.spans, { kind: 'invalid' }] });
  assert.deepEqual(sessionJson(serialized), valid);
});
