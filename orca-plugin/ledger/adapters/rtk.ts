import type { Source } from '../adapter.ts';

/** RTK's command history: read like an Agent's SQLite source, but it is not an Agent (no Sessions or Spans). */
export const rtk: Source = {
  kind: 'rtk',
  root: 'Library/Application Support/rtk/history.db',
  commands: 'commands',
  capture: { strategy: 'sqlite-tables', tables: [{ name: 'commands' }] },
  note: 'SQLite đọc chỉ: mỗi lệnh RTK là một bản ghi commands (token gốc, token tiết kiệm, thời gian chạy, dự án).',
};
