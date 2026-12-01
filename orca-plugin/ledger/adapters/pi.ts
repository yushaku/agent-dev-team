import type { AgentAdapter } from '../adapter.ts';

export const pi: AgentAdapter = {
  kind: 'pi',
  id: 'pi',
  root: '.pi/agent/sessions',
  capture: { strategy: 'jsonl-append', extension: '.jsonl' },
  note: 'JSONL: cộng input, cacheRead, cacheWrite và output của assistant, usage, compaction và branch_summary trên mọi nhánh lịch sử; reasoning nằm trong output. ID và thời điểm bản ghi chống đếm trùng khi fork/replay. Model giữ provider; Run lấy từ lệnh điều phối và biên nhận tạo Run thành công.',
};
