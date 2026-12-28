// What needs the PO before a PR from a long-lived branch. Read-only but for the fetch.
import { Refusal } from '../config/refusal.ts';
import { commitOf, gitIn } from '../state/repo.ts';

const rows = (text: string) => text.split('\n').filter((line) => line !== '');

/** Lines at HEAD that still come from `sha`. */
function liveLines(cwd: string, sha: string) {
  return rows(gitIn(cwd, 'show', '--format=', '--name-only', sha).stdout)
    .filter((file) => gitIn(cwd, 'cat-file', '-e', `HEAD:${file}`).status === 0)
    .flatMap((file) => rows(gitIn(cwd, 'blame', '--line-porcelain', 'HEAD', '--', file).stdout))
    .filter((line) => line.startsWith(`${sha} `)).length;
}

export function preflight(cwd: string, target: string, remote: string) {
  const git = (...args: string[]) => gitIn(cwd, ...args).stdout;
  const fetched = gitIn(cwd, 'fetch', '-q', '--', remote);
  if (fetched.status !== 0) {
    throw new Refusal(`${fetched.stderr}team: pr-preflight: git fetch ${remote} failed`);
  }
  const up = `${remote}/${target}`;
  if (!commitOf(cwd, up)) {
    throw new Refusal(`pr-preflight: ${up} not found after fetch`);
  }
  const range = `${up}..HEAD`;
  const authors = new Map<string, number>();
  for (const author of rows(git('log', '--format=%an <%ae>', range))) {
    authors.set(author, (authors.get(author) ?? 0) + 1);
  }
  const me = git('config', 'user.email').trim();
  const foreign = rows(git('log', '--format=%H%x09%ae%x09%s', range)).flatMap((row) => {
    const [sha = '', email = '', ...subject] = row.split('\t');
    const known =
      email === me || git('branch', '-r', '--contains', sha).trim() !== '' || rows(git('cherry', up, sha)).some((line) => line.startsWith(`- ${sha}`));
    return known ? [] : [`ask PO: ${sha.slice(0, 9)} by ${email} (${subject.join(' ')}) is on no remote branch and not in ${target}`];
  });
  const wip = rows(git('log', '-i', '--grep=^wip', '--format=%H%x09%s', range)).map((row) => {
    const [sha = '', ...subject] = row.split('\t');
    return { name: `wip ${sha.slice(0, 9)} (${subject.join(' ')})`, live: liveLines(cwd, sha) };
  });
  const ask = foreign.length + wip.filter((w) => w.live > 0).length;
  return [
    `outgoing ${range}: ${git('rev-list', '--count', range).trim()} commit(s)`,
    ...[...authors].toSorted(([a], [b]) => a.localeCompare(b)).map(([author, count]) => `  ${String(count)} ${author}`),
    ...foreign,
    ...wip.map(({ name, live }) => (live > 0 ? `${name}: ${String(live)} live line(s); squash on merge, do not drop` : `${name}: no live lines; safe to drop`)),
    `preflight: ${ask > 0 ? `${String(ask)} item(s) for the PO` : 'nothing for the PO'}`,
  ];
}
