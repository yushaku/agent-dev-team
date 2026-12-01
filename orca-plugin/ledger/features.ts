import { basename, join } from 'node:path';
import { dir, ls } from './metadata.ts';
import type { UsageRow } from './protocol.ts';

export const median = (ns: number[]) => {
  const a = ns.slice().sort((a, b) => a - b),
    i = Math.floor(a.length / 2);
  return a.length ? (a[i] + a[(a.length - 1) >> 1]) / 2 : null;
};
export function featureDir(repo: string | null | undefined, branch: string | null | undefined) {
  const name = basename(branch || '');
  return repo && !['', '.', '..'].includes(name) ? join(repo, '.team', name) : null;
}
export function rounds(folder: string | null) {
  if (!folder || !dir(join(folder, 'reports'))) return null;
  return new Set(
    ls(join(folder, 'reports'))
      .filter((n) => /.*-builder-r.*\.md$/.test(n))
      .map((n) => n.match(/-builder-r(\d+)/)?.[1])
      .filter(Boolean)
      .map(Number),
  ).size;
}
export function loaded(s: Pick<UsageRow, 'hooks' | 'skills'>): Record<string, number> {
  return Object.fromEntries([
    ...Object.keys(s.hooks || {}).map((k): [string, number] => [k, 1]),
    ...Object.entries(s.skills || {}).map(([k, v]): [string, number] => [k, v[0]]),
  ]);
}
