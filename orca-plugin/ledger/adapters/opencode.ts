import type { AgentAdapter } from '../adapter.ts';

export const opencode: AgentAdapter = {
  kind: 'opencode',
  id: 'opencode',
  root: '.local/share/opencode/opencode.db',
  capture: {
    strategy: 'sqlite-tables',
    tables: [
      { name: 'session_v2', full: true },
      // Rows are updated in place (an assistant message gets its tokens when it completes, a tool part its result): a session whose row count or latest time_updated changed is rescanned.
      { name: 'session_message', fingerprint: { sql: 'SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_message GROUP BY session_id', keyed: 'table' } },
      {
        name: 'session_part',
        where: "type='tool'",
        fingerprint: { sql: "SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_part WHERE type='tool' GROUP BY session_id", keyed: 'table' },
      },
    ],
  },
  note: 'SQLite đọc chỉ (schema session_v2): mỗi tin nhắn assistant trong session_message là một lượt gọi (input không gồm cache, cache đọc, cache ghi, output; reasoning cộng vào output). Phần chênh giữa tổng của session_v2 và tổng các tin nhắn (vd. lượt đặt tiêu đề) thành một lượt gọi lúc bắt đầu phiên. Tool lấy từ session_part loại tool.',
};
