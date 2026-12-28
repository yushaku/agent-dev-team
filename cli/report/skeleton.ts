// The prefilled report of a new Dispatch. A report a worker already wrote at that path (an earlier Dispatch)
// is kept as <name>-<its dispatch>.md.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { teamBin } from '../config/env.ts';
import { skeletonMark } from './markdown.ts';
import type { Finding } from '../state/finding.ts';

type Skeleton = {
  path: string;
  role: string;
  run: string;
  task: string;
  dispatch: string;
  workspace: string;
  branch: string;
  kind?: string;
  findings?: Finding[];
};

const RESULT = '## Result';
const EVIDENCE = '## Evidence';
const FINDINGS = '## Findings';
const generated = 'set by team submit from the team finding records';

/** OPTIONAL lines naming the findings a fix round answers, or a re-review verifies. */
function hints(kind: string | undefined, findings: Finding[]) {
  const [status, command] =
    kind === 'fix' ? ['open', 'answer {id} --commit <sha> | --reject "<evidence>"'] : ['answered', 'verify {id} resolved|open --evidence "<what you checked>"'];
  if (kind !== 'fix' && kind !== 're-review') {
    return [];
  }
  return findings
    .filter((f) => f.status === status)
    .map((f) => `OPTIONAL: ${f.id} ${f.severity} fix at ${f.location}: team finding ${command.replace('{id}', f.id)}`);
}

function body({ role, kind, findings = [] }: Skeleton) {
  const todo = hints(kind, findings);
  const leftovers = ['## Leftovers', 'OPTIONAL: open risks and human steps.'];
  switch (role) {
    case 'builder':
      return [
        RESULT,
        'FILL: the behavior delivered and criteria left unmet; team submit adds the verdict (else --partial|--blocked|--failed "<reason>").',
        EVIDENCE,
        'FILL: each acceptance criterion with its check and result; failing-before and passing-after output; the team verify lines (run it after the final commit); other raw logs under logs/.',
        FINDINGS,
        ...(todo.length > 0 ? todo : ['OPTIONAL: fix rounds: notes on the findings you answered with team finding answer.']),
        '## Changed paths',
        'OPTIONAL: paths changed.',
        '## Commit body',
        'OPTIONAL: when committing or delivering.',
        ...leftovers,
      ];
    case 'reviewer':
      return [
        RESULT,
        'FILL: the reviewed base...HEAD; team submit adds the verdict (else --blocked|--inconclusive "<reason>").',
        EVIDENCE,
        'FILL: team verify --reuse lines; acceptance evidence inspected; targeted checks run.',
        ...todo,
        '## Standards',
        generated,
        '## Spec',
        generated,
        ...leftovers,
      ];
    case 'qc':
      return [
        RESULT,
        'FILL: the tested base...HEAD and the build it ran on; pass --verdict (ship, fix first, needs human, blocked).',
        EVIDENCE,
        'FILL: coverage: each area applies or skip (with files or reason); each check pass, fail or not checked, with its evidence.',
        FINDINGS,
        'FILL: Q1.. blockers first: area, severity, steps, expected/actual, evidence, cause file:line, proposed fix and test; suspects marked; or "No findings."',
        '## Human review',
        'FILL: at most five diff spots where human judgment adds the most, each with the reason.',
        ...leftovers,
      ];
    default:
      return [
        RESULT,
        'FILL: the answer to the investigation question; pass --verdict (confirmed, not reproduced, needs clarification, blocked).',
        EVIDENCE,
        'FILL: requirements summary (at most 10 lines); reproduction and impact; confirmed cause or labelled hypotheses; affected path:line.',
        FINDINGS,
        'OPTIONAL: proposed next step and effort drivers; ticket replies add a client-language draft and a PO translation.',
        ...leftovers,
      ];
  }
}

/** Names `dispatch` in the header of an existing report; what the worker wrote stays. */
export function rebind(path: string, dispatch: string) {
  const [head = '', ...parts] = readFileSync(path, 'utf8').split('\n## ');
  writeFileSync(path, [head.replace(/^Dispatch:.*$/m, `Dispatch: ${dispatch}`), ...parts].join('\n## '));
}

export function writeSkeleton(skeleton: Skeleton) {
  const { path, role, run, task, dispatch, workspace, branch } = skeleton;
  mkdirSync(dirname(path), { recursive: true });
  const old = existsSync(path) ? readFileSync(path, 'utf8') : '';
  if (existsSync(path) && !old.split('\n').some((l) => l.startsWith(skeletonMark))) {
    const kept = `${path.replace(/\.md$/, '')}-${/^Dispatch:\s*(\S+)/m.exec(old)?.[1] ?? 'previous'}.md`;
    renameSync(path, kept);
    process.stderr.write(`kept earlier report: ${kept}\n`);
  }
  const head = [
    `${skeletonMark}: replace every FILL line; delete OPTIONAL lines you do not use; then run: ${teamBin()} submit ${path}${role === 'qc' || role === 'support-engineer' ? ' --verdict "<word>"' : ''} -->`,
    `Role: ${role}`,
    `Run: ${run}`,
    `Task: ${task}`,
    `Dispatch: ${dispatch}`,
    `Workspace: ${workspace} (branch ${branch})`,
    'Revision: set by team submit',
    '',
  ];
  writeFileSync(path, [...head, ...body(skeleton)].join('\n') + '\n');
}
