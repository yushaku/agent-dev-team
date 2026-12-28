import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { scratchRun } from './fixture.ts';

const GOAL = 'Ship export\nwith a header row';
const SCOPE = 'src/\nand docs/';
const SELECTION = '--selection';
const BUILD_ARGS = ['start', 'builder', '--catalog', 'w', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'x'];
const REVIEW = ['review', '--catalog', 't'];
const IMPLEMENTED = 'implemented';
const PASS = 'pass';
const CHANGES = 'changes requested';

type Record = {
  role: string;
  kind: string;
  round: number | null;
  goal: string;
  scope: string;
  output: string;
  spec: string;
  dispatches: { terminal?: string }[];
  verdict?: string;
  processed?: { report: string; revision: string; next: string };
};

function run() {
  const at = scratchRun();
  appendFileSync(join(at.repo, '.git/info/exclude'), '.team\n');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: at.repo, env: at.vars, encoding: 'utf8' }).trim();
  git('switch', '-q', '-c', 'feat/x');
  const state = at.state();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, workspace: { ...(state.workspace as object), branch: 'feat/x' } }));
  const commit = (name: string) => {
    writeFileSync(join(at.repo, name), name);
    git('add', '.');
    git('commit', '-qm', name);
    return git('rev-parse', 'HEAD');
  };
  const tasks = () => Object.entries(at.state().tasks as { [id: string]: Record });
  const last = () => {
    const found = tasks().at(-1);
    assert.ok(found);
    return { id: found[0], ...found[1] };
  };
  /** As `team submit` stores it: a written report and the Task's verdict. */
  const submitted = (verdict: string, of = last().id) => {
    const found = tasks().find(([key]) => key === of);
    assert.ok(found);
    const [id, { output }] = found;
    mkdirSync(join(at.feature, 'reports'), { recursive: true });
    writeFileSync(output, `## Result\n${verdict}.\n`);
    const all = at.state();
    const record = (all.tasks as { [id: string]: object })[id];
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...all, tasks: { ...(all.tasks as object), [id]: { ...record, verdict } } }));
    return id;
  };
  const finding = (task: string, severity = 'must') =>
    at.ok(['finding', 'add', '--task', task, '--axis', 'spec', '--severity', severity, '--location', 'a.ts:1', 'broken']);
  const built = () => {
    commit('one');
    at.ok(BUILD_ARGS);
    return submitted(IMPLEMENTED);
  };
  const reviewed = (verdict: string) => {
    at.ok(REVIEW);
    return submitted(verdict);
  };
  const specText = () => readFileSync(last().spec, 'utf8');
  return { ...at, git, commit, tasks, last, submitted, finding, built, reviewed, specText };
}

void test('each round records the processed report on its Task and nothing in handoff.md', () => {
  const at = run();
  const handoff = join(at.feature, 'handoff.md');
  writeFileSync(handoff, 'mine\n');
  const build = at.built();
  const review = at.reviewed(CHANGES);
  at.ok(['fix']);
  const fix = at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  const head = at.git('rev-parse', 'HEAD');
  const of = (id: string) => at.tasks().find(([key]) => key === id)?.[1].processed;
  assert.deepEqual(of(build), { report: 'reports/01-builder.md', revision: head, next: 'review' });
  assert.deepEqual(of(review), { report: 'reports/02-reviewer.md', revision: head, next: 'fix r1' });
  assert.deepEqual(of(fix), { report: 'reports/03-builder-r1.md', revision: head, next: 're-review r1' });
  assert.equal(readFileSync(handoff, 'utf8'), 'mine\n');
});

void test('review, fix and rereview refuse the wrong stored verdict by name, and take no --read-as', () => {
  const at = run();
  at.commit('one');
  at.ok(BUILD_ARGS);
  at.refused(REVIEW, /review: build task_\d+ has no stored verdict; builder report missing/);
  at.submitted('partial');
  at.refused(REVIEW, /review: build task_\d+ is "partial", not implemented/);
  at.submitted(IMPLEMENTED);
  at.refused(['rereview'], /rereview: Builder Task task_\d+ is build, not a fix/);
  at.reviewed(PASS);
  at.refused(['fix'], /fix: review task_\d+ is "pass", not changes requested/);
  for (const command of [REVIEW, ['fix'], ['rereview']]) {
    at.refused([...command, '--read-as', PASS], /unknown --read-as/);
  }
  at.submitted(CHANGES);
  at.ok(['fix']);
  at.submitted('blocked');
  at.refused(['rereview'], /rereview: fix task_\d+ is "blocked", not implemented/);
});

void test('a retro Task of the same work never ends the review chain', () => {
  const at = run();
  at.built();
  const review = at.reviewed(CHANGES);
  at.finding(review);
  at.ok(['start', 'reviewer', '--kind', 'other', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro']);
  at.ok(['fix']);
  at.ok(['finding', 'answer', 'P1', '--reject', 'not reachable']);
  at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  assert.match(at.specText(), /Prior findings: P1 Must fix;/);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding verify P1/);
});

void test('fix and rereview keep the whole Goal and Scope and list the open findings', () => {
  const at = run();
  at.built();
  const review = at.reviewed(CHANGES);
  at.finding(review);
  at.finding(review, 'should');
  at.ok(['fix']);
  assert.deepEqual([at.last().goal, at.last().scope, at.last().round], [GOAL, SCOPE, 1]);
  assert.match(at.specText(), /Open findings: P1 Must fix, P2 Should fix\./);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding answer P1/);
  at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  assert.deepEqual([at.last().goal, at.last().scope, at.last().kind], [GOAL, SCOPE, 're-review']);
  assert.match(at.specText(), /Prior findings: P1 Must fix, P2 Should fix;/);
});

/** A build, its review and two fix rounds that each ended in changes requested. */
function failedTwice(at: ReturnType<typeof run>) {
  at.built();
  at.reviewed(CHANGES);
  for (let fixes = 0; fixes < 2; fixes += 1) {
    at.ok(['fix']);
    at.submitted(IMPLEMENTED);
    at.ok(['rereview']);
    at.submitted(CHANGES);
  }
}

void test('a third fix round is refused until --round 3', () => {
  const at = run();
  failedTwice(at);
  at.refused(['fix'], /round 3 would follow two failed fix rounds; ask the PO.*--round 3/);
  at.ok(['fix', '--round', '3']);
  assert.equal(at.last().round, 3);
});

void test('the next review starts at the last passed revision while it is in the branch; --base overrides', () => {
  const at = run();
  at.built();
  at.reviewed(PASS);
  const passed = at.git('rev-parse', '--short', 'HEAD');
  assert.match(at.specText(), /Review main\.\.\./);
  at.commit('two');
  at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  at.ok(REVIEW);
  assert.match(at.specText(), new RegExp(`Review ${passed}\\.\\.\\.`));
});

void test('a passed revision that left the branch falls back to the base branch', () => {
  const at = run();
  at.built();
  at.reviewed(PASS);
  at.git('reset', '-q', '--hard', 'main');
  at.commit('two');
  at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  at.refused([...REVIEW, '--base', 'nope'], /review: base nope is not a commit/);
  at.ok(REVIEW);
  assert.match(at.specText(), /Review main\.\.\./);
  at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  at.ok([...REVIEW, '--base', 'HEAD']);
  assert.match(at.specText(), /Review HEAD\.\.\./);
});

const RETRO = ['start', 'reviewer', '--kind', 'other', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro'];
const terminalOf = (at: ReturnType<typeof run>, id: string) =>
  at
    .tasks()
    .find(([key]) => key === id)?.[1]
    .dispatches.at(-1)?.terminal;

void test('P1: a planned review of the same work does not replace the review the fix answers', () => {
  const at = run();
  at.built();
  const review = at.reviewed(CHANGES);
  at.finding(review);
  const spec = at.ok(['spec', 'reviewer', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'planned']);
  at.ok(['task', spec]);
  at.ok(['fix']);
  const report = at.last().output;
  assert.match(readFileSync(report, 'utf8'), /team finding answer P1/);
  writeFileSync(report, readFileSync(report, 'utf8').replaceAll(/^FILL:.*$/gm, 'done'));
  const checked = at.call(['submit', '--check', report]);
  assert.match(checked.stderr, /Must fix findings not answered: P1/);
});

void test('P2: rereview checks the review the fix answered, not the latest of another ticket', () => {
  const at = run();
  const ticket = (name: string) => {
    const path = join(at.feature, `${name}.md`);
    writeFileSync(path, `# ${name}\n`);
    return path;
  };
  const [a, b] = [ticket('a'), ticket('b')];
  const build = (path: string) => {
    at.commit(`${String(at.tasks().length)}.txt`);
    at.ok(['start', 'builder', '--catalog', 'w', '--ticket', path, SELECTION, 'x']);
    at.submitted(IMPLEMENTED);
  };
  build(a);
  const first = at.reviewed(CHANGES);
  at.finding(first);
  build(b);
  const second = at.reviewed(CHANGES);
  at.finding(second);
  at.ok(['start', 'builder', '--kind', 'fix', '--round', '1', '--catalog', 'w', '--ticket', a, SELECTION, 'x']);
  at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  assert.match(at.specText(), /Refs: \S*02-reviewer\.md;/);
  assert.match(at.specText(), /Prior findings: P1 Must fix;/);
});

void test('P3: rereview goes to the Reviewer of the reviewed work, not the latest reviewer terminal', () => {
  const at = run();
  at.built();
  const review = at.reviewed(CHANGES);
  at.ok(RETRO);
  at.ok(['fix']);
  at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  assert.equal(terminalOf(at, at.last().id), terminalOf(at, review));
});

void test('P4: a supplied round must be the next one', () => {
  const at = run();
  failedTwice(at);
  at.refused(['fix', '--round', '1'], /fix: --round 1 is not the next round 3/);
});

void test('P5: the recovery dispatch after a refused worker-start records the processed report', () => {
  const at = run();
  const build = at.built();
  assert.equal(at.call(REVIEW, { FAKE_FAIL: 'orchestration worker-start' }).status, 1);
  at.ok(['dispatch', 'x', at.last().id]);
  assert.equal(at.tasks().find(([key]) => key === build)?.[1].processed?.next, 'review');
  at.refused(REVIEW, /already follows/);
});

void test('P7: a Builder retro of the same work does not count as the fix or lend it its terminal', () => {
  const at = run();
  const build = at.built();
  at.reviewed(CHANGES);
  at.ok(['start', 'builder', '--kind', 'other', '--catalog', 'w', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro']);
  at.submitted(IMPLEMENTED);
  at.ok(['fix']);
  assert.equal(at.last().kind, 'fix');
  assert.equal(terminalOf(at, at.last().id), terminalOf(at, build));
});

void test('P8: round links are bound when the Task is created, not when the spec is written', () => {
  const at = run();
  at.built();
  const judged = (role: string, kind: string, catalog: string) =>
    at.ok(['spec', role, '--kind', kind, '--round', '1', '--catalog', catalog, '--goal', GOAL, '--scope', SCOPE, SELECTION, 'planned']);
  const fixSpec = judged('builder', 'fix', 'w');
  const againSpec = judged('reviewer', 're-review', 't');
  at.refused(['task', fixSpec], /task: a fix needs the review it answers/);
  const review = at.reviewed(CHANGES);
  at.finding(review);
  at.refused(['task', againSpec], /task: a re-review needs the fix it checks/);
  const fix = at.ok(['task', fixSpec]);
  at.ok(['dispatch', 'x', fix]);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding answer P1/);
  at.ok(['finding', 'answer', 'P1', '--reject', 'not reachable']);
  at.submitted(IMPLEMENTED);
  at.ok(['dispatch', 'x', at.ok(['task', againSpec])]);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding verify P1/);
});

void test('P9: a retried build or fix is reviewed again; each Dispatch only once', () => {
  const at = run();
  const build = at.built();
  at.reviewed(PASS);
  const retried = (id: string, name: string) => {
    at.ok(['dispatch', 'x', id]);
    at.commit(name);
    at.submitted(IMPLEMENTED, id);
  };
  retried(build, 'repair');
  const review = at.reviewed(CHANGES);
  at.refused(REVIEW, /already follows/);
  at.finding(review);
  at.ok(['fix']);
  const fix = at.submitted(IMPLEMENTED);
  at.ok(['rereview']);
  at.submitted(CHANGES);
  retried(fix, 'repair2');
  at.ok(['rereview']);
  at.refused(['rereview'], /already follows/);
});

void test('S1: review help names the three-dot range it dispatches', () => {
  const at = run();
  assert.match(at.ok(['review', '--help']), /base\.\.\.HEAD/);
  assert.doesNotMatch(at.ok(['review', '--help']), /base\.\.HEAD/);
});
