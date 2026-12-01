/** How an Agent's raw input is captured into the archive; the strategies live in files.ts, the adapter supplies the parameters. */
export type SqliteTable = {
  name: string;
  /** Rescanned whole on every change; the others continue from a rowid watermark. */
  full?: boolean;
  /** The table may be missing from the source. */
  optional?: boolean;
  /** SQL condition that limits the rows archived. */
  where?: string;
  /** Revisit this many rowids below the watermark. */
  lookBack?: number;
  /** Rows are updated in place: a per-session fingerprint query; a session whose fingerprint changed is rescanned. `requires` lists columns the table must have; `keyed: 'table'` stores the fingerprint under [table, session]. */
  fingerprint?: { sql: string; requires?: string[]; keyed?: 'table' };
};
export type FileFilter = { extension: string /** File names to skip. */; exclude?: RegExp };
export type Capture =
  | ({ strategy: 'jsonl-append' } & FileFilter)
  | ({ strategy: 'json-whole' } & FileFilter)
  | { strategy: 'sqlite-tables'; tables: SqliteTable[] };

import type { Session, ToolEvent } from './session.ts';

/** An input the ledger reads: its Source Kind, default root under the home directory (`AGENT_LEDGER_<KIND>` overrides it), Capture Strategy and methodology note. */
export type Source = {
  kind: string;
  root: string;
  capture: Capture;
  note: string /** A source of command rows (RTK) rather than Sessions: the table that holds them. */;
  commands?: string;
};
/** One archived row of a SQLite source: its table, archive item key and the row's columns. */
export type SourceRow = { table: string; item: string; row: Record<string, unknown> };
/**
 * One Agent: a Source plus the public id its usage is shown under, how it parses raw input into a Session, how its native
 * tool calls become Tool Events, and what replay needs to know about it.
 */
export type AgentAdapter = Source & {
  id: string;
  /** The CSS colour of its series in the dashboard; an Agent without one gets a colour hashed from its id. */
  colour?: string;
  /** Native tool call (name, arguments) → Tool Events. The shared code derives skills, searches, Team markers, Tasks and Runs from them. */
  tools(name: string, args: unknown): ToolEvent[];
  /** A file source: the replayed text of one file → Session. */
  parse?(path: string, text: string): Session;
  /** Replay: the file has no session id of its own, so it takes the id of its previous generation. */
  inherits?(session: Session, path: string, text: string): boolean;
  /** Replay: merges an older generation's text with a newer one; the default unions JSONL lines. */
  merge?(old: string, fresh: string): string;
  /** A directory under the home directory that holds skill documents only this Agent has, and the name shown as their source. */
  skillRoot?: { path: string; label: string };
  /** A SQLite source: the tables that hold a session's own row (`id`) and its child rows (`session_id`), and how all current rows of one session become a Session (null: not enough rows yet). */
  rows?: { head: string[]; children: string[]; parse(rows: SourceRow[]): Session | null };
};
