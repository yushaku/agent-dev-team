import type { AgentAdapter } from '../adapter.ts';

export const claude: AgentAdapter = {
  kind: 'claude',
  id: 'claude',
  root: '.claude/projects',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'Mỗi dòng assistant có message.usage (input, cache đọc, cache ghi, output, thinking); cùng message.id lặp lại theo từng khối nội dung nên chỉ đếm một lần, kể cả giữa các file. Gồm cả file subagent.',
};
