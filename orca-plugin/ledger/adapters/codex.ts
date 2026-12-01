import type { AgentAdapter } from '../adapter.ts';

export const codex: AgentAdapter = {
  kind: 'codex',
  id: 'codex',
  root: '.codex/sessions',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'Mỗi bản ghi token_usage_record là một lượt gọi; input trừ cached_input_tokens (input của Codex đã gồm cache). Model và effort lấy từ turn_context của cùng turn.',
};
