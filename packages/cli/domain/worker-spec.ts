// The spec a worker gets: all it needs to do one Task and hand it in. Pure text, built from what `team` recorded.
import { changesRequested } from './state.ts';

/** For a shell: as is when safe, else in single quotes. */
export const quoted = (word: string): string => (/^[\w./-]+$/.test(word) ? word : `'${word.replaceAll("'", String.raw`'\''`)}'`);

export type SpecInput = {
  readonly feature: string;
  readonly ticket: string;
  readonly role: string;
  /** The role's skill: a directory of `skillsDir`. */
  readonly skill: string;
  readonly round: number;
  /** 1, one more each time the same step is dispatched again. */
  readonly attempt: number;
  /** Absolute. */
  readonly ticketFile: string;
  readonly skillsDir: string;
  /** The absolute path of the running CLI. */
  readonly teamBin: string;
  readonly work: Work;
  /** What the Orchestrator decided on this ticket since gate1, oldest first. */
  readonly notes?: readonly string[];
  /** For the worker that did the ticket's last step in this role: it already read the skill. */
  readonly followUp?: boolean;
};

export type Work =
  | { readonly kind: 'ticket' }
  /** `reports` are the reviews that asked for changes, `poAnswer` what the PO said on rejecting gate 2: either or both. */
  /** `merge` is the feature branch the ticket's branch now conflicts with. */
  | { readonly kind: 'fix'; readonly reports: readonly string[]; readonly poAnswer?: string; readonly merge?: string }
  /** `from` is a commit or a branch, absent when the ticket's start was not recorded; `report` and `commit` are of the work under review, absent when it was not reported. */
  | { readonly kind: 'review'; readonly of: string; readonly from?: string; readonly report?: string; readonly commit?: string };

/** What a worker may report: `review` for a role that reviews another's work, `work` for the rest. */
const verdicts = {
  work: ['implemented', 'partial', 'blocked', 'failed'],
  review: ['pass', changesRequested, 'inconclusive'],
};
/** For a shell, as `--verdict` takes them. */
export const verdictList = (kind: keyof typeof verdicts): string => verdicts[kind].map(quoted).join(', ');
export const isVerdict = (kind: keyof typeof verdicts, verdict: string): boolean => verdicts[kind].includes(verdict);

/** Inside the worker's workspace. One per attempt: a replaced worker that is still writing never overwrites its replacement. */
const reportFile = ({ feature, ticket, role, round, attempt }: SpecInput): string =>
  `.team/${feature}/reports/${ticket}-${role}-r${String(round)}${attempt > 1 ? `-a${String(attempt)}` : ''}.md`;

export function workerSpec(input: SpecInput): string {
  const { feature, ticket, role, skill, round, attempt, ticketFile, skillsDir, teamBin, work, notes = [], followUp } = input;
  const report = reportFile(input);
  const review = work.kind === 'review';
  const commit = review ? (work.commit ?? '<reviewed sha>') : '<sha>';
  const start = followUp
    ? `- More work on the same ticket, in the same role. The skill \`${skillsDir}/${skill}/SKILL.md\` still applies.
- Ticket: \`${ticketFile}\`. Read it again: it may have changed since.`
    : `- Role: ${role}. Load the skill \`${skillsDir}/${skill}/SKILL.md\` before you start. Where it differs from this Task, this Task wins.
- Ticket: \`${ticketFile}\`. Read it in full.`;
  return `# Ticket ${ticket}: ${role}, round ${String(round)}

${start}
- Round: ${String(round)}.

## Work

${workText(work)}
${notesText(notes)}
## Report

Write \`${report}\` in this worktree: what you did, the evidence, what is left. Do not commit it.

## Finish

Run this from this worktree, once:

\`\`\`sh
${quoted(teamBin)} submit --feature ${feature} --ticket ${ticket} --role ${role} --round ${String(round)} --attempt ${String(attempt)} --verdict <verdict> --report ${report} ${review ? `--commit ${commit}` : `[--commit ${commit}]`}
\`\`\`

- \`<verdict>\` is one of: ${verdictList(review ? 'review' : 'work')}.
- \`--commit\` is ${review ? 'the commit you reviewed; a `pass` needs it' : 'your last commit; leave it out when you made none'}.
- It reports to the Orchestrator for you: do not send worker_done yourself.
`;
}

const notesText = (notes: readonly string[]): string =>
  notes.length > 0
    ? `
## Orchestrator's decisions

They add to the ticket and win over a review: leave a finding they overrule unfixed, and do not raise it again. A later one wins over an earlier one.

${notes.map((note, index) => `${String(index + 1)}. ${note.trim().replaceAll('\n', '\n   ')}`).join('\n')}
`
    : '';

const rangeText = (from: string | undefined, to: string): string =>
  from
    ? `\`${from}..${to}\` (\`git log ${from}..${to}\`, \`git diff ${from}...${to}\`)`
    : `up to \`${to}\`; where this ticket started was not recorded. Find its first commit in the report and \`git log ${to}\`, and review from there, not the whole branch`;

function workText(work: Work): string {
  switch (work.kind) {
    case 'ticket': {
      return "Do your role's part of the ticket. Commit code changes on this worktree's branch.";
    }
    case 'fix': {
      const answer = work.poAnswer && `The PO rejected gate 2. Fix what the answer asks for in this ticket:\n\n${work.poAnswer.replaceAll(/^/gm, '> ')}`;
      const reports = work.reports.map((path) => `\`${path}\``).join(', ');
      const review = reports && `The review asked for changes: ${reports}. Fix what it lists, and answer each finding in your report.`;
      const merge =
        work.merge &&
        `This ticket's branch conflicts with the feature branch \`${work.merge}\`. First \`git merge ${work.merge}\` in this worktree, resolve the conflicts so both sides' work stays, and commit the merge. It is reviewed again.`;
      return [merge, answer, review, "Commit on this worktree's branch."].filter(Boolean).join('\n\n');
    }
    case 'review': {
      const to = work.commit ?? 'HEAD';
      return `Review the ${work.of}'s work; change no code.

- Report: ${work.report ? `\`${work.report}\`` : 'none was submitted'}.
- Commit: ${work.commit ? `\`${work.commit}\`` : 'none was reported; review `HEAD`'}.
- Range: ${rangeText(work.from, to)}.`;
    }
  }
}
