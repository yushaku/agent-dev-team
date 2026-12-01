import type { AgentAdapter } from '../adapter.ts';

export const hermes: AgentAdapter = {
  kind: 'hermes',
  id: 'hermes',
  root: '.hermes/state.db',
  capture: {
    strategy: 'sqlite-tables',
    tables: [
      { name: 'sessions', full: true },
      {
        name: 'messages',
        lookBack: 256,
        // Messages are updated in place: a session whose counts or newest rowid changed is rescanned.
        fingerprint: {
          requires: ['session_id', 'active', 'compacted'],
          sql: 'SELECT session_id,count(*) AS n,sum(active) AS active,sum(compacted) AS compacted,CAST(max(rowid) AS TEXT) AS latest FROM messages GROUP BY session_id',
        },
      },
      { name: 'system_prompts', optional: true },
      { name: 'session_model_usage', full: true, optional: true },
    ],
  },
  note: 'SQLite đọc chỉ: một hàng sessions mỗi phiên với token tổng hợp, xếp vào ngày bắt đầu phiên. Không có số lượt gọi hay context mỗi lượt, nên không phân bổ khi phiên chứa nhiều Run hoặc Task.',
};
