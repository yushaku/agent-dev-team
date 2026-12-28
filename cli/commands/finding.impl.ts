// Review findings: open -> answered (Builder) -> resolved, or open again (Reviewer).
import { Refusal } from '../config/refusal.ts';
import { axes, type Finding, findingOf, nextId, readFindings, severities, statuses, writeFinding } from '../records/finding.ts';
import { withLock } from '../state/lock.ts';
import { commitIn } from '../state/repo.ts';
import { factsOf, runInfo, tasksOf } from '../state/run.ts';
import { readState, type State } from '../state/store.ts';
import type { Context } from './context.ts';
import { open } from './feature.ts';
import { findingMissing } from './finding.rules.ts';
import type { AddFlags, AnswerFlags, ListFlags, VerifyFlags } from './finding.spec.ts';
import { say } from './output.ts';

const isAxis = (axis: string): axis is Finding['axis'] => Object.hasOwn(axes, axis);

const reviewKinds = new Set(['review', 're-review']);

function checkReviewTask(action: string, state: State, task: string) {
  const record = tasksOf(state).find(([id]) => id === task)?.[1];
  if (record?.role !== 'reviewer' || !reviewKinds.has(factsOf(record, `tasks.${task}`)?.kind ?? '')) {
    throw new Refusal(`finding ${action}: ${task} is not a review Task in run.json`);
  }
  return record;
}

export function addFinding(this: Context, { task, axis, severity, location }: AddFlags, text: string) {
  const { dir } = open(this.feature);
  const missing = findingMissing.add;
  if (!task) {
    throw new Refusal(`finding add: ${missing.task}`);
  }
  if (!isAxis(axis)) {
    throw new Refusal(`finding add: ${missing.axis}`);
  }
  if (!severities.includes(severity)) {
    throw new Refusal(`finding add: ${missing.severity}`);
  }
  if (!/^\S.*:[1-9]\d*$/.test(location)) {
    throw new Refusal(`finding add: ${missing.location}`);
  }
  if (!text.trim()) {
    throw new Refusal(`finding add: ${missing.text}`);
  }
  withLock(dir, () => {
    if (checkReviewTask('add', readState(dir), task).submitted !== undefined) {
      throw new Refusal(`finding add: ${task} is already submitted`);
    }
    const id = nextId(dir, axis);
    writeFinding(dir, { id, task, axis, severity, location, text, status: 'open', answer: null, evidence: null });
    say(id);
  });
}

export function answerFinding(this: Context, { commit, reject }: AnswerFlags, id: string) {
  const { dir } = open(this.feature);
  if ((commit === undefined) === (reject === undefined)) {
    throw new Refusal('finding answer: pass --commit <sha> or --reject "<evidence>"');
  }
  if (reject !== undefined && !reject.trim()) {
    throw new Refusal('finding answer: empty --reject evidence');
  }
  withLock(dir, () => {
    const found = findingOf(dir, id);
    if (found.status !== 'open') {
      throw new Refusal(`finding answer: ${id} is ${found.status}, not open`);
    }
    let answer: Finding['answer'] = { rejected: reject ?? '' };
    if (commit !== undefined) {
      const { path, branch } = runInfo(readState(dir));
      const sha = commitIn(path, commit, branch);
      if (!sha) {
        throw new Refusal(`finding answer: --commit ${commit} is not a commit in ${branch}`);
      }
      answer = { commit: sha };
    }
    writeFinding(dir, { ...found, status: 'answered', answer });
  });
}

export function verifyFinding(this: Context, { evidence }: VerifyFlags, id: string, status: string) {
  const { dir } = open(this.feature);
  if (status !== 'resolved' && status !== 'open') {
    throw new Refusal(`finding verify: ${findingMissing.verify['resolved|open']}`);
  }
  if (!evidence.trim()) {
    throw new Refusal(`finding verify: ${findingMissing.verify.evidence}`);
  }
  withLock(dir, () => {
    const found = findingOf(dir, id);
    if (found.status !== 'answered') {
      throw new Refusal(`finding verify: ${id} is ${found.status}, not answered`);
    }
    writeFinding(dir, { ...found, status, evidence });
  });
}

export function listFindings(this: Context, { task, status }: ListFlags) {
  const { dir } = open(this.feature);
  if (status !== undefined && !statuses.some((s) => s === status)) {
    throw new Refusal(`finding list: unknown --status ${status} (${statuses.join('|')})`);
  }
  if (task !== undefined) {
    checkReviewTask('list', readState(dir), task);
  }
  for (const f of readFindings(dir)) {
    if ((task === undefined || f.task === task) && (status === undefined || f.status === status)) {
      say([f.id, f.status, f.severity, f.task, f.location, f.text.replaceAll(/\s+/g, ' ')].join('\t'));
    }
  }
}
