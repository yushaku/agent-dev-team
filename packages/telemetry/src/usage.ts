import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { priceOf, type TokenPrice } from './prices.ts';

export interface Tokens {
  fresh: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  /** A detail of `output`, never added to it. */
  reasoning: number;
}

export interface SessionUsage {
  tokens: Tokens;
  /** USD; undefined when any part of the usage cannot be priced. */
  costUsd: number | undefined;
  unpricedModels: string[];
}

export interface SessionQuery {
  /** The ledger's agent id: `claude`, `codex`, ... */
  agent: string;
  /** The provider's session id. */
  sessionId: string;
  /** The dispatch's window, for a session that served several; `fromNs` is included, `toNs` is not. */
  fromNs?: bigint;
  toNs?: bigint;
}

/** One unit of usage as the ledger's projection stores it (packages/orca-plugin/ledger/session.ts); `ts` is in seconds. */
interface LedgerSpan {
  ts: number | null;
  model: string;
  tokens: Tokens;
  key: string | null;
  kind: 'call' | 'aggregate' | 'residual';
}

/**
 * The newest projection of the session and of its subagents, whose ids extend it with `:`. Undefined when any of them is in a
 * layout without `spans` (an older ledger's `calls` tuples): a sum without it would be too low.
 */
function projected(path: string, { agent, sessionId }: SessionQuery): LedgerSpan[] | undefined {
  const db = new DatabaseSync(path, { readOnly: true, timeout: 2000 });
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'dashboard_sessions'").get()) {
      return [];
    }
    // `sid` is the session's id. Choosing by it reads only this session's `data`; a subagent's `<id>:…` sorts below `<id>;`.
    const rows = db
      .prepare(
        `WITH ours AS (
           SELECT version, sid, data FROM dashboard_sessions
            WHERE (sid = ? OR (sid >= ? AND sid < ?)) AND json_extract(data, '$.agent') = ?
         )
         SELECT data FROM ours WHERE version = (SELECT max(version) FROM ours AS o WHERE o.sid = ours.sid)`,
      )
      .all(sessionId, `${sessionId}:`, `${sessionId};`, agent);
    const sessions = rows.map((row) => (JSON.parse(String(row['data'])) as { spans?: LedgerSpan[] }).spans);
    return sessions.every((spans) => Array.isArray(spans)) ? sessions.flat() : undefined;
  } finally {
    db.close();
  }
}

/** A message copied into several files is one message, as the dashboard counts it. */
function unique(spans: LedgerSpan[]): LedgerSpan[] {
  const seen = new Set<string>();
  return spans.filter(({ key }) => {
    const repeated = key !== null && seen.has(key);
    if (key !== null) {
      seen.add(key);
    }
    return !repeated;
  });
}

/** Undefined when a total that has no call times would have to be cut. */
function windowed(spans: LedgerSpan[], { fromNs, toNs }: SessionQuery): LedgerSpan[] | undefined {
  if (fromNs === undefined && toNs === undefined) {
    return spans;
  }
  if (spans.some((span) => span.kind !== 'call' || span.ts === null)) {
    return undefined;
  }
  return spans.filter((span) => {
    const at = BigInt(Math.round(Number(span.ts) * 1_000_000)) * 1000n;
    return (fromNs === undefined || at >= fromNs) && (toNs === undefined || at < toNs);
  });
}

/** One span's cost in millionths of a USD (tokens × price per 1M); undefined when it cannot be known. */
function priced({ model, tokens, kind }: LedgerSpan): number | undefined {
  const price = priceOf(model);
  if (!price || (price.cacheWriteVaries && tokens.cacheWrite)) {
    return undefined;
  }
  const input = tokens.fresh + tokens.cacheRead + tokens.cacheWrite;
  if (price.long && kind !== 'call' && input > price.long.overInputTokens) {
    // A total over the threshold does not say how large each request was. One within it bounds every request.
    return undefined;
  }
  const rate: TokenPrice = price.long && input > price.long.overInputTokens ? price.long : price;
  return tokens.fresh * rate.input + tokens.cacheRead * rate.cacheRead + tokens.cacheWrite * rate.cacheWrite + tokens.output * rate.output;
}

function total(spans: LedgerSpan[]): SessionUsage {
  const tokens: Tokens = { fresh: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 };
  const unpriced = new Set<string>();
  let cost: number | undefined = 0;
  for (const span of spans) {
    for (const name of Object.keys(tokens) as (keyof Tokens)[]) {
      tokens[name] += span.tokens[name];
    }
    const spent = priced(span);
    if (spent === undefined) {
      unpriced.add(span.model);
    }
    cost = spent === undefined || cost === undefined ? undefined : cost + spent;
  }
  return { tokens, costUsd: cost === undefined ? undefined : cost / 1_000_000, unpricedModels: [...unpriced] };
}

/**
 * The tokens and cost of an agent session, from the ledger's projected sessions (`dashboard_sessions`, which the dashboard's
 * query worker keeps current). Undefined is unknown, never zero. Throws on a ledger it cannot read.
 */
export function sessionUsage(ledgerHome: string, query: SessionQuery): SessionUsage | undefined {
  const path = join(ledgerHome, 'ledger.sqlite');
  const found = existsSync(path) ? projected(path, query) : undefined;
  const spans = found && windowed(unique(found), query);
  return spans?.length ? total(spans) : undefined;
}
