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
export type FileFilter = { extension: string; /** File names to skip. */ exclude?: RegExp };
export type Capture =
  | ({ strategy: 'jsonl-append' } & FileFilter)
  | ({ strategy: 'json-whole' } & FileFilter)
  | { strategy: 'sqlite-tables'; tables: SqliteTable[] };

/** An input the ledger reads: its Source Kind, default root under the home directory (`AGENT_LEDGER_<KIND>` overrides it), Capture Strategy and methodology note. */
export type Source = { kind: string; root: string; capture: Capture; note: string };
/** One Agent: a Source plus the public id its usage is shown under. */
export type AgentAdapter = Source & { id: string };
