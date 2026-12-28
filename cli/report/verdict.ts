// The verdict of a report: flags a worker passes, or computed. Nothing is read from the worker's prose.
import { Refusal } from '../config/refusal.ts';
import type { Finding } from '../state/finding.ts';

export type VerdictFlags = {
  readonly verdict?: string;
  readonly partial?: string;
  readonly blocked?: string;
  readonly failed?: string;
  readonly inconclusive?: string;
};

type Flag = keyof VerdictFlags;
const roles: Record<'builder' | 'reviewer' | 'qc' | 'support-engineer', { words: string[]; flags: Flag[] }> = {
  builder: { words: ['implemented', 'partial', 'blocked', 'failed'], flags: ['partial', 'blocked', 'failed'] },
  reviewer: { words: ['pass', 'changes requested', 'blocked', 'inconclusive'], flags: ['blocked', 'inconclusive'] },
  qc: { words: ['ship', 'fix first', 'needs human', 'blocked'], flags: ['verdict'] },
  'support-engineer': { words: ['confirmed', 'not reproduced', 'needs clarification', 'blocked'], flags: ['verdict'] },
};
export type Role = keyof typeof roles;
export const isRole = (role: string): role is Role => Object.hasOwn(roles, role);
export const rolesNamed = Object.keys(roles).join(', ');

/** The word a flag gives, with its reason; undefined: the verdict is computed (Builder, Reviewer without a flag). */
export function givenVerdict(role: Role, flags: VerdictFlags) {
  const { flags: own, words } = roles[role];
  const given = (['verdict', 'partial', 'blocked', 'failed', 'inconclusive'] as const).filter((f) => flags[f] !== undefined);
  const foreign = given.find((f) => !own.includes(f));
  if (foreign) {
    throw new Refusal(`submit: --${foreign} is not a ${role} flag`);
  }
  const flag = given.at(0);
  if (given.length > 1) {
    throw new Refusal(`submit: pass one of ${given.map((f) => `--${f}`).join(', ')}`);
  }
  const value = flag ? (flags[flag] ?? '') : '';
  const word = value.trim().replaceAll(/\s+/g, ' ');
  if (own[0] === 'verdict') {
    if (!flag) {
      throw new Refusal(`submit: --verdict required (${words.join(', ')})`);
    }
    if (!words.includes(word)) {
      throw new Refusal(`submit: --verdict ${word} is not one of ${words.join(', ')}`);
    }
    return { word, reason: '' };
  }
  if (flag && !word) {
    throw new Refusal(`submit: --${flag} needs a reason`);
  }
  return flag ? { word: flag, reason: value } : undefined;
}

/** Whether `line` starts with a verdict word of the role. */
export const typedVerdict = (role: Role, line: string) => roles[role].words.some((w) => new RegExp(String.raw`^${w}($|[.:,;\s])`, 'i').test(line));

/** A Task's own findings, and the unresolved ones of the reviews it answers (decision 17). */
export const scoped = (findings: Finding[], task: string, prior: ReadonlySet<string>) =>
  findings.filter((f) => f.task === task || (prior.has(f.task) && f.status !== 'resolved'));

const unsettled = (findings: Finding[]) => findings.filter((f) => f.severity === 'must' && f.status !== 'resolved');
export const unanswered = (findings: Finding[]) => findings.filter((f) => f.severity === 'must' && f.status === 'open');
export const reviewerVerdict = (findings: Finding[]) => (unsettled(findings).length > 0 ? 'changes requested' : 'pass');
