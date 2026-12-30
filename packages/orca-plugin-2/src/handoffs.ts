import { PARSER_VERSION } from '../../orca-plugin/ledger/derived.ts';
import { runData } from '../../orca-plugin/ledger/run-data.ts';
import { openLedger } from './ledger.ts';
import type { HandoffFlow } from './protocol.ts';

export function readHandoffs({ runId }: { runId: string }): HandoffFlow | null {
  using db = openLedger();
  if (!db?.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'dashboard_orca'").get()) {
    return null;
  }
  const rows = db.prepare('SELECT path,data FROM dashboard_orca WHERE version=? ORDER BY source').all(PARSER_VERSION);
  const { runs, dispatches } = runData(rows, Date.now() / 1000, null);
  const run = runs.find(({ id }) => id === runId);
  if (!run) {
    return null;
  }
  const tasks = new Map(run.tasks.map((task) => [task.id, task]));
  const blocks: HandoffFlow['blocks'] = [];
  for (const dispatch of dispatches) {
    const task = dispatch.task ? tasks.get(dispatch.task) : undefined;
    if (task && dispatch.from !== null) {
      blocks.push({
        title: task.title || 'Giao việc',
        role: task.role || 'Worker',
        start: dispatch.from,
        end: dispatch.to,
        kind: 'worker',
      });
    }
  }
  for (const gate of run.gates) {
    if (gate.created !== null) {
      blocks.push({
        title: gate.question.slice(0, 180) || 'Chờ duyệt',
        role: gate.stage === 'delivery' ? 'Duyệt bàn giao' : 'Duyệt',
        start: gate.created,
        end: gate.resolved,
        kind: 'gate',
      });
    }
  }
  const roleOf = (actor: string, task: string | null | undefined) => (actor === 'coordinator' ? 'orchestrator' : (tasks.get(task ?? '')?.role ?? null));
  const events = run.events.map(({ at, kind, from, to, text, body, from_actor, from_task, to_actor, to_task }) => ({
    at,
    kind,
    role: roleOf(from_actor, from_task),
    toRole: roleOf(to_actor, to_task),
    from,
    to,
    text: text.slice(0, 180),
    excerpt: kind === 'message' || kind === 'peer' ? `${body.slice(0, 300)}${body.length > 300 ? '…' : ''}` : '',
  }));
  blocks.sort((a, b) => a.start - b.start);
  const start = Math.min(run.created ?? Infinity, blocks[0]?.start ?? Infinity, events[0]?.at ?? Infinity);
  return { title: run.objective, start: Number.isFinite(start) ? start : 0, blocks, events };
}
