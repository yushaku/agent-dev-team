import type { AgentAdapter } from '../adapter.ts';

export const jcode: AgentAdapter = {
  kind: 'jcode',
  id: 'jcode',
  root: '.jcode/sessions',
  capture: { strategy: 'json-whole', extension: '.json' },
  note: 'Mỗi phiên là một file JSON; token_usage của từng tin nhắn assistant (input, cache đọc, cache ghi, output). Không có effort.',
};
