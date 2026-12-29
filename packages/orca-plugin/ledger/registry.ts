// The explicit list of what the ledger reads. Add an Agent: one adapter file and one entry here (plus its import); remove it: the reverse.
// Its archive stays when an adapter goes; projection skips sources of an unregistered kind.
import type { AgentAdapter, Source } from './adapter.ts';
import { claude } from './adapters/claude.ts';
import { codex } from './adapters/codex.ts';
import { commandCode } from './adapters/command-code.ts';
import { hermes } from './adapters/hermes.ts';
import { jcode } from './adapters/jcode.ts';
import { opencode } from './adapters/opencode.ts';
import { pi } from './adapters/pi.ts';
import { rtk } from './adapters/rtk.ts';

/** Every source the ledger ingests, in ingest order: the Agents and RTK. One entry per adapter drives discovery, capture, replay and projection. */
export const SOURCES: Source[] = [claude, codex, jcode, pi, hermes, rtk, opencode, commandCode];
const isAgent = (source: Source): source is AgentAdapter => 'tools' in source;
/** The registered Agents (the sources that are not just inputs, such as RTK). */
export const adapters = () => SOURCES.filter(isAgent);
export const sourceOf = (kind: string) => SOURCES.find((s) => s.kind === kind);
export const adapterOf = (kind: string) => adapters().find((a) => a.kind === kind);
/** The extra directories (under the home directory) that hold skill documents only some Agent has. */
export const skillRoots = () => adapters().flatMap((a) => (a.skillRoot ? [a.skillRoot] : []));

/** Replayed text of one file of a registered Agent → Session. */
export function parseFile(kind: string, path: string, text: string) {
  const adapter = adapterOf(kind);
  if (!adapter?.parse) {
    throw Error('no file parser for source kind ' + kind);
  }
  return adapter.parse(path, text);
}
