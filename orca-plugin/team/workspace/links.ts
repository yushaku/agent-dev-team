// `.team` and config `worktree_links` linked into a feature worktree, hidden from its git status.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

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

const git = (cwd: string, ...args: string[]) => spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });

/** A ".team/" ignore line matches a directory, not the symlink, and an untracked link would block `git worktree remove`. */
function exclude(worktree: string, names: string[]) {
  const file = join(git(worktree, 'rev-parse', '--path-format=absolute', '--git-common-dir').stdout.trim(), 'info/exclude');
  for (const name of names) {
    if (linked(join(worktree, name))?.isSymbolicLink() && git(worktree, 'check-ignore', '-q', name).status !== 0) {
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `/${name}\n`);
    }
  }
}

/** Existing paths in the worktree stay. */
export function linkWorktree(main: string, worktree: string, links: string[]) {
  const names = ['.team', ...links.filter(Boolean)];
  for (const name of names) {
    linkInto(join(main, name), join(worktree, name));
  }
  exclude(worktree, names);
}
