// After a stored pass: verify, Gate 2 on the review Task, board in-review.
import { relative } from 'node:path';
import { verifyAtHead } from '../checks/verify.ts';
import { Refusal } from '../config/refusal.ts';
import { gateRecords } from '../state/gates.ts';
import { commitOf, dirtyOf, gitIn, headOf, shortOf } from '../state/repo.ts';
import { withTask } from '../state/run.ts';
import { readState, updateState } from '../state/store.ts';
import type { AcceptFlags } from './accept.spec.ts';
import { runBoard } from './board.impl.ts';
import type { Context } from './context.ts';
import { openGate } from './gate.impl.ts';
import { checkVerdict, factsIn, round } from './rounds.impl.ts';
import { refuseFill } from './spec.impl.ts';

const GATE = 'gate2';

/** What the PO accepts must be what the Reviewer read; returns the note on what was not. */
function unreviewedNote(path: string, target: string | null, why: string | undefined) {
  const dirty = dirtyOf(path).join(',');
  if (dirty) {
    throw new Refusal(`accept: uncommitted changes in ${path} (${dirty}); commit and review them, or remove them`);
  }
  const reviewed = target ? commitOf(path, target) : '';
  if (!reviewed) {
    if (!why) {
      throw new Refusal(
        'accept: cannot tell which commit the review read (no usable target on its Task), so HEAD cannot be compared. Have it reviewed again, or pass --unreviewed "<why that is fine>"',
      );
    }
    return `; reviewed commit unknown: ${why}`;
  }
  const diff = gitIn(path, 'diff', '--name-only', reviewed, 'HEAD');
  if (diff.status !== 0) {
    throw new Refusal(`${diff.stderr}team: accept: cannot compare HEAD with the reviewed ${reviewed.slice(0, 9)}`);
  }
  const changed = diff.stdout.trim().replaceAll('\n', ',');
  if (!changed) {
    return '';
  }
  if (!why) {
    throw new Refusal(
      `accept: changed since the reviewed ${reviewed.slice(0, 9)}: ${changed.slice(0, 300)}. Send it to the Reviewer, or pass --unreviewed "<why it needs no review>"`,
    );
  }
  return `; unreviewed since ${reviewed.slice(0, 9)}: ${why}`;
}

/** Whether gate2 is open for this delivery already; another open gate2 is refused. */
function gateIsOpen(dir: string, task: string, material: string | undefined) {
  const gate = gateRecords(readState(dir)).findLast((g) => g.name === GATE && g.status === 'open');
  if (gate && (gate.task !== task || (material && material !== gate.material))) {
    throw new Refusal(
      `accept: gate2 is open with material ${gate.material} on ${gate.task}; resolve it (team gate resolve gate2 --answer ...) before accepting with other material`,
    );
  }
  return gate !== undefined;
}

/** What Gate 2 needs besides a green verify: a passed review of exactly what is checked out. */
function reviewed(named: string | undefined, flags: AcceptFlags) {
  const { dir, info, order, project, review } = round(named);
  if (!review) {
    throw new Refusal('accept: no dispatched review Task in run.json');
  }
  const [id] = review;
  const later = order.slice(order.indexOf(review) + 1).find(([, t]) => t.role === 'builder');
  if (later) {
    throw new Refusal(`accept: builder Task ${later[0]} already follows reviewer Task ${id}`);
  }
  checkVerdict('accept: review', review, 'pass');
  const { output, target } = factsIn(review);
  const note = unreviewedNote(info.path, target, flags.unreviewed);
  return { dir, path: info.path, project, id, output, note, opened: gateIsOpen(dir, id, flags.material), head: headOf(info.path) };
}

export async function runAccept(this: Context, flags: AcceptFlags) {
  refuseFill('accept', flags);
  const before = reviewed(this.feature, flags);
  const { path } = before;
  if (!(await verifyAtHead(before.project, before.dir, path, true))) {
    throw new Refusal(`accept: verify failed at ${shortOf(path, before.head, 7)}; not at Gate 2`);
  }
  // Again: the commands of verify, or anyone while they ran, may have changed the checkout or the review.
  const { dir, id, output, note, opened, head } = reviewed(this.feature, flags);
  if (head !== before.head) {
    throw new Refusal(`accept: HEAD moved from ${shortOf(path, before.head, 7)} to ${shortOf(path, head, 7)} during verify; run team accept again`);
  }
  if (!opened) {
    const question = 'Gate 2: accept this delivery? Evidence, merge risks and leftovers are in the material';
    openGate.call(this, { material: flags.material || output, task: id, question }, GATE);
  }
  const processed = { report: relative(dir, output), revision: head, next: `Gate 2 (PO)${note}` };
  updateState(dir, (state) => withTask(state, id, { processed }));
  runBoard.call(this, {}, 'in-review');
}
