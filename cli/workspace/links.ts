// `.team` and config `worktree_links` linked into a feature worktree, hidden from its git status.
import { appendFileSync, existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gitIn } from '../state/repo.ts';

const linked = (path: string) => lstatSync(path, { throwIfNoEntry: false });

function linkInto(source: string, target: string) {
  if (linked(target)) {
    return;
  }
  if (!existsSync(source)) {
    process.stderr.write(`team: skip link, missing ${source}\n`);
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  symlinkSync(source, target);
}

/** A ".team/" ignore line matches a directory, not the symlink, and an untracked link would block `git worktree remove`. */
function exclude(worktree: string, names: string[]) {
  for (const name of names) {
    if (linked(join(worktree, name))?.isSymbolicLink()) {
      ignore(worktree, name);
    }
  }
}

/** Adds `name` to info/exclude unless git ignores it already. */
export function ignore(checkout: string, name: string) {
  if (gitIn(checkout, 'check-ignore', '-q', name).status === 0) {
    return;
  }
  const file = join(gitIn(checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir').stdout.trim(), 'info/exclude');
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `/${name}\n`);
}

const namesOf = (links: string[]) => ['.team', ...links.filter(Boolean)];

/** Hides the links of a worktree from its git status, also those added since `team init`. */
export const hideLinks = (worktree: string, links: string[]) => {
  exclude(worktree, namesOf(links));
};

/** Existing paths in the worktree stay. */
export function linkWorktree(main: string, worktree: string, links: string[]) {
  for (const name of namesOf(links)) {
    linkInto(join(main, name), join(worktree, name));
  }
  hideLinks(worktree, links);
}
