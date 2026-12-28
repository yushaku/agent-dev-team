// The worker's end: check the report, compute or take the verdict, store it, then tell the Orchestrator.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { object, parse, text } from '../../ledger/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { type Finding, readFindings } from '../records/finding.ts';
import { axisLines, bodyOf, rewrite, sections, written } from '../report/markdown.ts';
import { givenVerdict, isRole, reviewerVerdict, type Role, rolesNamed, scoped, typedVerdict, unanswered, type VerdictFlags } from '../report/verdict.ts';
import { dirtyOf, headOf, shortOf } from '../state/repo.ts';
import { factsOf, priorReviews, runInfo, type Task, tasksOf } from '../state/run.ts';
import { hasState, readState, type State, updateState } from '../state/store.ts';
import { legacyOutput, verifiedGreen } from './legacy.ts';
import { note, say } from './output.ts';
import { isFile, refuseFill } from './spec.impl.ts';
import type { SubmitFlags } from './submit.spec.ts';

type Report = { path: string; dir: string; content: string; role: Role; task: string; dispatch: string };

const header = (content: string, name: string) => new RegExp(`^${name}:[ \\t]*(.*)$`, 'm').exec(content.split('\n## ')[0] ?? '')?.[1]?.trim() ?? '';

function readReport(named: string): Report {
  if (!isFile(named)) {
    throw new Refusal(`submit: ${named} not found`);
  }
  const path = resolve(named);
  const dir = dirname(dirname(path));
  if (!hasState(basename(dir))) {
    throw new Refusal(`submit: ${path} is not in a feature's reports/ (no run.json in ${dir})`);
  }
  const content = readFileSync(path, 'utf8');
  const role = header(content, 'Role');
  if (!isRole(role)) {
    throw new Refusal(`submit: Role: must be one of ${rolesNamed}`);
  }
  return { path, dir, content, role, task: header(content, 'Task'), dispatch: header(content, 'Dispatch') };
}

function recordOf(state: State, { task, role }: Report) {
  const record = tasksOf(state).find(([id]) => id === task)?.[1];
  if (record?.role !== role) {
    throw new Refusal(`submit: ${task || 'the report (no Task: line)'} is not a ${role} Task in run.json`);
  }
  return record;
}

/** What the text alone shows as unfinished. */
function textErrors({ content, role }: Report, previous: string) {
  const rows = content.split('\n');
  const fills = rows.flatMap((l, i) => (l.startsWith('FILL:') ? [i + 1] : []));
  const { parts } = sections(content);
  const needed = ['Evidence', ...(role === 'qc' ? ['Findings'] : [])];
  const [first = ''] = written(bodyOf(parts, 'Result')).filter((l) => l !== previous);
  return [
    ...(fills.length > 0 ? [`unfilled FILL lines: ${fills.join(',')}`] : []),
    ...needed.filter((title) => written(bodyOf(parts, title)).length === 0).map((title) => `## ${title} is empty`),
    ...(typedVerdict(role, first) ? [`## Result starts with a verdict word, "${first.slice(0, 40)}": team submit writes the verdict, say it with a flag`] : []),
  ];
}

const verdictLine = (word: string, reason: string) => (word ? `${word}.${reason ? ` ${reason.trim().replaceAll(/\s+/g, ' ')}` : ''}` : '');

type Git = { path: string; head: string; dirty: string };

/** What a computed or passing word needs: an implemented Builder, a passing Reviewer. */
function proofErrors(word: string, git: Git, dir: string, findings: Finding[]) {
  const errors: string[] = [];
  if (word === 'implemented') {
    const open = unanswered(findings).map((f) => f.id);
    if (git.dirty) {
      errors.push(`implemented with uncommitted changes in ${git.path}: ${git.dirty} (commit them, or pass --partial)`);
    }
    if (open.length > 0) {
      errors.push(`Must fix findings not answered: ${open.join(',')} (team finding answer)`);
    }
  }
  if (word === 'implemented' || word === 'pass') {
    const log = join(dir, 'logs', `verify-${shortOf(git.path, git.head)}.log`);
    if (!verifiedGreen(git.path, log)) {
      errors.push(`${word} needs a green verify at HEAD: run team verify${word === 'pass' ? ' --reuse' : ''} (no ok ${log})`);
    }
  }
  return errors;
}

/** A Reviewer's report covers its Review-Target, whatever HEAD is by now. */
function revisionOf({ head, dirty }: Git, role: Role, target: string) {
  if (role !== 'reviewer') {
    return `${head} (${dirty ? `uncommitted: ${dirty}` : 'clean'})`;
  }
  if (!target) {
    return 'unknown (no Review-Target in the spec)';
  }
  if (target === head) {
    return `${head} (${dirty ? `uncommitted: ${dirty}` : 'clean'})`;
  }
  note(`team: submit: HEAD is ${head.slice(0, 9)}, this review's target is ${target.slice(0, 9)}; the report covers the target only`);
  return `${target} (reviewed; HEAD is now ${head.slice(0, 9)})`;
}

/** Everything submit decides, from run.json, the records and git. */
function evaluate(state: State, report: Report, flags: VerdictFlags) {
  const { dir, content, role, task } = report;
  const record = recordOf(state, report);
  const info = runInfo(state);
  const findings = scoped(readFindings(dir), task, priorReviews(tasksOf(state), task));
  const given = givenVerdict(role, flags);
  const word = given?.word ?? (role === 'reviewer' ? reviewerVerdict(findings) : 'implemented');
  const reason = given?.reason ?? '';
  const previous = verdictLine(text(record.verdict), text(record.reason));
  const git = { path: info.path, head: headOf(info.path), dirty: dirtyOf(info.path).join(',') };
  const errors = [...textErrors(report, previous), ...proofErrors(word, git, dir, findings)];
  if (errors.length > 0) {
    throw new Refusal(`${errors.map((e) => `submit: ${e}`).join('\nteam: ')}\nteam: submit: fix ${report.path} and run it again`);
  }
  const revision = revisionOf(git, role, factsOf(record, `tasks.${task}`)?.target ?? '');
  const generated = role === 'reviewer' ? { Standards: axisLines(findings, 'S'), Spec: axisLines(findings, 'P') } : undefined;
  const next = rewrite(content, { verdictLine: verdictLine(word, reason), previous, revision, findings: generated });
  return { word, reason, revision, next, record, info };
}

function session(from: string | undefined) {
  const id = from ?? text(object(parse(legacyOutput(['whoami']))).session);
  if (!id) {
    throw new Refusal('submit: no Orca session found here; pass --from <the orca_session_id from your preamble>');
  }
  return from ?? `orca_session_id:${id}`;
}

const resultOf = (report: string) => bodyOf(sections(report).parts, 'Result').join(' ').replaceAll(/\s+/g, ' ').trim();

/** `team solo` (qc): the worker is its own Orchestrator, so the Task is closed here. */
function finishSolo(report: Report, record: Task, run: string, workspace: string, word: string, body: string) {
  const { dir, path, task } = report;
  const status = word === 'blocked' ? 'in progress' : 'completed';
  if (status === 'completed') {
    orcaCall(['orchestration', 'task-update', '--id', task, '--run', run, '--status', status, '--result', `${body} Report: ${path}`]);
    updateState(dir, (state) => {
      const all = object(state.tasks);
      return { ...state, tasks: { ...all, [task]: { ...object(all[task]), done: word } } };
    });
  }
  const dispatch = record.dispatches.at(-1)?.id ?? (text(object(record.self).dispatch) || '-');
  const row = `- Processed: ${task} | ${dispatch} | ${relative(dir, path)} | ${word} | ${shortOf(workspace, 'HEAD', 7)} | PO\n`;
  appendFileSync(join(dir, 'handoff.md'), row);
  say(`Task ${task}: ${status} (qc). Report: ${path}`);
}

export function submitReport(flags: SubmitFlags, named: string) {
  refuseFill('submit', flags);
  const report = readReport(named);
  const { dir, path, role, task, dispatch } = report;
  if (flags.check) {
    const { word, revision } = evaluate(readState(dir), report, flags);
    say(`report ok: ${role}, ${word}, ${revision}`);
    return;
  }
  const run = header(report.content, 'Run');
  if (!run || !dispatch) {
    throw new Refusal('submit: Run, Task and Dispatch lines are required to send worker_done (--check validates only)');
  }
  let from = '';
  let done: ReturnType<typeof evaluate> | undefined;
  updateState(dir, (state) => {
    done = evaluate(state, report, flags);
    // After the report's own errors, and before anything is written.
    from = role === 'qc' ? '' : session(flags.from);
    writeFileSync(path, done.next);
    const { word, reason, record } = done;
    const { reason: _old, ...rest } = record;
    const stored = { ...rest, submitted: true, verdict: word, ...(reason ? { reason } : {}) };
    return { ...state, tasks: { ...object(state.tasks), [task]: stored } };
  });
  if (!done) {
    return;
  }
  const { word, revision, next, record, info } = done;
  say(`report ok: ${role}, ${word}, ${revision}`);
  const result = resultOf(next);
  const body = flags.summary || result.slice(0, 600);
  if (role === 'qc') {
    finishSolo(report, record, info.run, info.path, word, body);
    return;
  }
  const outcome = word === 'blocked' || word === 'failed' ? 'failed' : 'succeeded';
  const receipt = orcaCall(
    ['orchestration', 'send', '--from', from, '--type', 'worker_done', '--subject', `${role}: ${result.slice(0, 80)}`]
      .concat(['--body', `${body} Report: ${path}`, '--task-id', task, '--dispatch-id', dispatch])
      .concat(['--outcome', outcome, '--report-path', path]),
  );
  say(`worker_done sent (${outcome}): ${JSON.stringify(receipt).slice(0, 200)}`);
  say('Done: return to an idle prompt.');
}
