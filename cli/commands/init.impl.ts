import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { object, text } from '../config/json.ts';
import { type Project, readProject } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { identity } from '../orca/identity.ts';
import { branchOf, mainCheckout, toplevel } from '../state/repo.ts';
import { createState, featureDir, hasState, readState, type State, teamDir } from '../state/store.ts';
import { linkWorktree } from '../workspace/links.ts';
import { claudeWriteCheck } from '../workspace/sandbox.ts';
import { tryBoard } from './board.impl.ts';
import type { Context } from './context.ts';
import { initMissing } from './init.rules.ts';
import type { InitFlags } from './init.spec.ts';
import { mark, note, say } from './output.ts';

const usesClaude = (project: Project) => Object.values(project.catalog).some((entry) => object(entry).agent === 'claude' && object(entry).enabled !== false);

/** A rerun only links what worktree_links gained since. */
function reuse(main: string, dir: string, project: Project) {
  const state = readState(dir);
  note(`team: reusing ${join(dir, 'run.json')}`);
  mark('init', text(state.run));
  const workspace = text(object(state.workspace).path);
  if (workspace && workspace !== main && existsSync(workspace)) {
    linkWorktree(main, workspace, project.worktreeLinks);
  }
  if (usesClaude(project)) {
    claudeWriteCheck(main);
  }
  return state;
}

function createWorktree(main: string, feature: string, branch: string, base: string) {
  const result = object(orcaCall(['worktree', 'create', '--repo', `path:${main}`, '--name', feature, '--branch', branch, '--base-branch', base]));
  const path = text(object(result.worktree).path) || text(result.path);
  if (!path) {
    throw new Refusal(`${JSON.stringify(result)}\nteam: init: worktree receipt has no path`);
  }
  return path;
}

/** This session's Orca identity, as `team whoami` reports it. */
function coordinator() {
  const { terminal, session, agent, kind } = identity();
  if (!terminal && !session) {
    return 'FILL: receiver identity and surface; team found no Orca identity in this environment';
  }
  return `${agent ?? '?'} ${kind ?? '?'}, terminal ${terminal ?? 'none'}, orca_session_id:${session ?? 'unknown'} (team whoami)`;
}

type Handoff = { next: string; skills: string };
const planned: Handoff = { next: 'grill-with-docs, to-spec, to-tickets', skills: 'orchestrator, orchestration; orca-cli only when a step needs it' };

/** The state of the feature's Run, created unless it exists. `handoff` words the first handoff.md. */
export function ensureRun(flags: InitFlags, feature: string, { next, skills } = planned): State {
  if (!feature || feature.startsWith('-')) {
    throw new Refusal(`init: ${initMissing.feature}`);
  }
  const { objective, here = false } = flags;
  if (!objective) {
    throw new Refusal(`init: ${initMissing.objective}`);
  }
  const main = mainCheckout();
  const dir = featureDir(feature);
  const project = readProject(teamDir());
  if (hasState(feature)) {
    return reuse(main, dir, project);
  }
  const base = flags.base || project.base;
  const path = here ? toplevel() : createWorktree(main, feature, flags.branch || `feat/${feature}`, base);
  const branch = branchOf(path);
  for (const name of ['specs', 'reports', 'logs', 'issues', 'inputs']) {
    mkdirSync(join(dir, name), { recursive: true });
  }
  if (path !== main) {
    linkWorktree(main, path, project.worktreeLinks);
  }
  const receipt = object(orcaCall(['orchestration', 'run-create', '--objective', objective]));
  const run = text(receipt.runId) || text(receipt.id);
  if (!run) {
    throw new Refusal('init: run-create receipt has no runId');
  }
  const selector = `path:${path}`;
  const state = {
    feature,
    objective,
    run,
    main,
    routingLog: join(dir, 'routing.jsonl'),
    workspace: { path, branch, base, selector },
    tasks: {},
  };
  createState(dir, state);
  mark('init', run);
  if (usesClaude(project)) {
    claudeWriteCheck(main);
  }
  const handoff = join(dir, 'handoff.md');
  if (!existsSync(handoff)) {
    const lines = [
      `# Handoff: ${objective}`,
      '',
      `- Repo: ${main}. Workspace: ${path}, branch ${branch} (base ${base}).`,
      `- Coordinator: ${coordinator()}.`,
      `- Run: ${run}. Routing log: routing.jsonl. State: run.json (bin/team).`,
      '- Stage: planning.',
      `- Tasks: see \`team status ${feature}\`.`,
      `- Next: ${next}.`,
      `- Skills: ${skills}.`,
      '',
    ];
    writeFileSync(handoff, lines.join('\n'));
  }
  tryBoard(selector, 'in-progress');
  if (!here && realpathSync(path) !== realpathSync(process.cwd())) {
    note(`team: workers start in ${path}. This session can stay where it is and keep running team commands;`);
    note('team: to move coordination there, write handoff.md and start a new coordinator session there.');
  }
  return state;
}

export function runInit(this: Context, flags: InitFlags, feature: string) {
  say(JSON.stringify(ensureRun(flags, feature), null, 2));
}
