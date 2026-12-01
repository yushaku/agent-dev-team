import type { AgentAdapter } from '../adapter.ts';

export const commandCode: AgentAdapter = {
  kind: 'commandcode',
  id: 'command-code',
  root: '.commandcode/projects',
  capture: { strategy: 'jsonl-append', extension: '.jsonl', exclude: /\.checkpoints\.jsonl$/ },
  note: 'JSONL mỗi phiên một file trong projects/<slug>/; mỗi tin nhắn assistant có usage (inputTokens đã gồm cache đọc, cache ghi, output) là một lượt gọi, đếm theo id tin nhắn nên phần lịch sử được replay không đếm hai lần. Repo lấy từ cwd của phiên; file không ghi nhánh nên phần lớn phiên không thuộc tính theo feature.',
};
