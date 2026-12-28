// Claude Code's sandbox limits writes to the worktree and sandbox.filesystem.allowWrite, and a worktree's .team
// is a link out of it. Granting it is the PO's call, so team only says what to add.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { array, object, parse, string } from '../../ledger/json.ts';
import { claudeConfigDir, userHome } from '../config/env.ts';

function allowed(settings: unknown) {
  const sandbox = object(object(settings).sandbox);
  const paths = array(string)(object(sandbox.filesystem).allowWrite) ?? [];
  return sandbox.enabled === true ? paths.map((p) => p.replace(/^~/, userHome()).replace(/(?<!\/)\/+$/, '')) : undefined;
}

export function claudeWriteCheck(main: string) {
  const file = join(claudeConfigDir(), 'settings.json');
  if (!existsSync(file)) {
    return;
  }
  let paths: string[] | undefined;
  try {
    paths = allowed(parse(readFileSync(file, 'utf8')));
  } catch {
    return; // Claude Code reports its own malformed settings
  }
  const dir = join(realpathSync(main), '.team');
  if (paths && !paths.some((p) => dir === p || dir.startsWith(`${p}/`))) {
    process.stderr.write(
      `team: Claude workers cannot write ${dir} (Claude sandbox). With PO approval add it to sandbox.filesystem.allowWrite and permissions.additionalDirectories in ${file}.\n`,
    );
  }
}
