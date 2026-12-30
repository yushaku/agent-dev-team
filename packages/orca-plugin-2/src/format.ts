// How the panel writes times and usage. Unknown is written as unknown, never as zero.
import type { UsageTotal } from './protocol.ts';

export function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) {
    return `${String(Math.round(ms / 1000))}s`;
  }
  return minutes < 60 ? `${String(minutes)}m` : `${String(Math.floor(minutes / 60))}h ${String(minutes % 60)}m`;
}

export function tokens(count: number | null): string {
  if (count === null) {
    return 'unknown';
  }
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`;
  }
  return count >= 1000 ? `${String(Math.round(count / 1000))}k` : String(count);
}

export const cost = (usd: number | null): string => (usd === null ? 'unknown' : `$${usd.toFixed(2)}`);

export const spent = (tokenCount: number | null, usd: number | null): string => `${tokens(tokenCount)} tokens, ${usd === null ? 'cost unknown' : cost(usd)}`;

export const count = (n: number, one: string, many = `${one}s`): string => `${String(n)} ${n === 1 ? one : many}`;

export const notCounted = ({ unknown }: UsageTotal): string => (unknown ? `${count(unknown, 'dispatch', 'dispatches')} not counted` : '');
