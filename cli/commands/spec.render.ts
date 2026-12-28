// The worker spec file, generated from the Task facts and flags. It is output only: nothing reads it back.
import { join } from 'node:path';
import { skillsDir, teamBin } from '../config/env.ts';
import type { Project } from '../config/project.ts';
import { dispatched, type Facts, type Task } from '../state/run.ts';
import type { SpecFlags } from './spec.spec.ts';

const skills = (facts: Facts, extra: readonly string[]) => {
  const dir = skillsDir();
  const review = facts.role === 'reviewer' && facts.kind !== 're-review' ? [`${dir}/code-review/SKILL.md`, `${dir}/anti-ai/SKILL.md`] : [];
  return [`${dir}/team-${facts.role}/SKILL.md first`, ...review, ...extra].join('; ');
};

function constraints(project: Project, extra: readonly string[]) {
  const config = [
    project.glossary && `Glossary: ${project.glossary}.`,
    project.adr && `ADRs: ${project.adr}.`,
    project.humanOnly.length > 0 && `Human only (list for the PO, do not perform): ${project.humanOnly.join(', ')}.`,
    project.gortex &&
      'Code search: gortex MCP first (`explore`, `search`, `relations`) for symbols, callers and impact; `rg` only for literal text. Do not `cat` whole files to find a symbol.',
  ].filter((line) => typeof line === 'string' && line !== '');
  const base = `Finish: the report at Output is prefilled; replace its FILL lines, then run \`${teamBin()} submit <Output path>\`. It checks the report and sends worker_done for you: do not send worker_done yourself. Worker communication: the Orchestrator via ask/reply. Browser: Orca via orca-cli only.`;
  return [base, ...config, ...extra].join(' ');
}

/** The latest Dispatch of every role so far, in the order the roles were first dispatched. */
function peers(tasks: [string, Task][]) {
  const byRole = new Map(dispatched(tasks).map(([id, t]) => [t.role, `${id} ${t.role} dispatch:${t.dispatches.at(-1)?.id ?? ''}`]));
  return [...byRole.values()].join('; ') || 'none yet';
}

type Run = { dir: string; run: string; routingLog: string; path: string; branch: string; hasSpec: boolean; tasks: [string, Task][] };

export function render(facts: Facts, flags: SpecFlags, project: Project, run: Run, number: string) {
  const work = facts.ticket ? [`Ticket: ${facts.ticket}`] : [`Goal: ${facts.goal ?? ''}`, `Scope: ${facts.scope ?? ''}`];
  const evidence = `${project.verify.join('; ') || 'the acceptance checks of this Task'}${project.serial ? ` (serial: ${project.serial})` : ''}`;
  return [
    `Role: ${facts.role}`,
    `Run: ${run.run}`,
    `Measurement: ${JSON.stringify({ kind: facts.kind, round: facts.round, cause: facts.cause })}`,
    `Routing: ${JSON.stringify(facts.routing)}`,
    `Routing-log: ${run.routingLog}`,
    `Selection: ${facts.selection ?? ''}`,
    ...work,
    run.hasSpec ? `Spec: ${join(run.dir, 'spec.md')}` : 'Spec: none (no to-spec for this feature)',
    `Workspace: path:${run.path}, branch ${run.branch}. Do not change checkout/branch without coordinator approval.`,
    ...(facts.target ? [`Review-Target: ${facts.target}`] : []),
    `Peers: ${peers(run.tasks)}`,
    `Constraints: ${constraints(project, flags.constraint ?? [])}`,
    `Skills: ${skills(facts, flags.skill ?? [])}`,
    `Refs: ${facts.refs.join('; ') || 'none'}`,
    `Evidence: ${evidence}`,
    `Output: ${facts.output} (prefilled at dispatch); raw logs ${join(run.dir, 'logs', `${number}-<command>.log`)}`,
    '',
  ].join('\n');
}
