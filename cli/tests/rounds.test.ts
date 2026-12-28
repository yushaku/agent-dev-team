import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_ARGS, each, flow, GOAL, REVIEW, SCOPE, test } from './fixture.ts';

const SELECTION = '--selection';
const IMPLEMENTED = 'implemented';
const PASS = 'pass';
const CHANGES = 'changes requested';
const NOT_REACHABLE = 'not reachable';

test('each round records the processed report on its Task and nothing in handoff.md', async () => {
  const at = flow();
  const handoff = join(at.feature, 'handoff.md');
  writeFileSync(handoff, 'mine\n');
  const build = await at.built();
  const review = await at.reviewed(CHANGES);
  await at.ok(['fix']);
  const fix = at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  const head = at.git('rev-parse', 'HEAD');
  const of = (id: string) => at.tasks().find(([key]) => key === id)?.[1].processed;
  assert.deepEqual(of(build), { report: 'reports/01-builder.md', revision: head, next: 'review' });
  assert.deepEqual(of(review), { report: 'reports/02-reviewer.md', revision: head, next: 'fix r1' });
  assert.deepEqual(of(fix), { report: 'reports/03-builder-r1.md', revision: head, next: 're-review r1' });
  assert.equal(readFileSync(handoff, 'utf8'), 'mine\n');
});

test('review, fix and rereview refuse the wrong stored verdict by name, and take no --read-as', async () => {
  const at = flow();
  at.commit('one');
  await at.ok(BUILD_ARGS);
  await at.refused(REVIEW, /review: build task_\d+ has no stored verdict; builder report missing/);
  at.submitted('partial');
  await at.refused(REVIEW, /review: build task_\d+ is "partial", not implemented/);
  at.submitted(IMPLEMENTED);
  await at.refused(['rereview'], /rereview: Builder Task task_\d+ is build, not a fix/);
  await at.reviewed(PASS);
  await at.refused(['fix'], /fix: review task_\d+ is "pass", not changes requested/);
  await each([REVIEW, ['fix'], ['rereview']], async (command) => {
    await at.refused([...command, '--read-as', PASS], /unknown --read-as/);
  });
  at.submitted(CHANGES);
  await at.ok(['fix']);
  at.submitted('blocked');
  await at.refused(['rereview'], /rereview: fix task_\d+ is "blocked", not implemented/);
});

test('a retro Task of the same work never ends the review chain', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  await at.ok(['start', 'reviewer', '--kind', 'other', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro']);
  await at.ok(['fix']);
  await at.ok(['finding', 'answer', 'P1', '--reject', NOT_REACHABLE]);
  at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  assert.match(at.specText(), /Prior findings: P1 Must fix;/);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding verify P1/);
});

test('fix and rereview keep the whole Goal and Scope and list the open findings', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  await at.finding(review, 'should');
  await at.ok(['fix']);
  assert.deepEqual([at.last().goal, at.last().scope, at.last().round], [GOAL, SCOPE, 1]);
  assert.match(at.specText(), /Open findings: P1 Must fix, P2 Should fix\./);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding answer P1/);
  at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  assert.deepEqual([at.last().goal, at.last().scope, at.last().kind], [GOAL, SCOPE, 're-review']);
  assert.match(at.specText(), /Prior findings: P1 Must fix, P2 Should fix;/);
});

/** A build, its review and two fix rounds that each ended in changes requested. */
async function failedTwice(at: ReturnType<typeof flow>) {
  await at.built();
  await at.reviewed(CHANGES);
  await each([1, 2], async () => {
    await at.ok(['fix']);
    at.submitted(IMPLEMENTED);
    await at.ok(['rereview']);
    at.submitted(CHANGES);
  });
}

test('a third fix round is refused until --round 3', async () => {
  const at = flow();
  await failedTwice(at);
  await at.refused(['fix'], /round 3 would follow two failed fix rounds; ask the PO.*--round 3/);
  await at.ok(['fix', '--round', '3']);
  assert.equal(at.last().round, 3);
});

test('the next review starts at the last passed revision while it is in the branch; --base overrides', async () => {
  const at = flow();
  await at.built();
  await at.reviewed(PASS);
  const passed = at.git('rev-parse', '--short', 'HEAD');
  assert.match(at.specText(), /Review main\.\.\./);
  at.commit('two');
  await at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  await at.ok(REVIEW);
  assert.match(at.specText(), new RegExp(`Review ${passed}\\.\\.\\.`));
});

test('a passed revision that left the branch falls back to the base branch', async () => {
  const at = flow();
  await at.built();
  await at.reviewed(PASS);
  at.git('reset', '-q', '--hard', 'main');
  at.commit('two');
  await at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  await at.refused([...REVIEW, '--base', 'nope'], /review: base nope is not a commit/);
  await at.ok(REVIEW);
  assert.match(at.specText(), /Review main\.\.\./);
  await at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  await at.ok([...REVIEW, '--base', 'HEAD']);
  assert.match(at.specText(), /Review HEAD\.\.\./);
});

const RETRO = ['start', 'reviewer', '--kind', 'other', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro'];
const terminalOf = (at: ReturnType<typeof flow>, id: string) =>
  at
    .tasks()
    .find(([key]) => key === id)?.[1]
    .dispatches.at(-1)?.terminal;

test('P1: a planned review of the same work does not replace the review the fix answers', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  const spec = await at.ok(['spec', 'reviewer', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'planned']);
  await at.ok(['task', spec]);
  await at.ok(['fix']);
  const report = at.last().output;
  assert.match(readFileSync(report, 'utf8'), /team finding answer P1/);
  writeFileSync(report, readFileSync(report, 'utf8').replaceAll(/^FILL:.*$/gm, 'done'));
  const checked = await at.call(['submit', '--check', report]);
  assert.match(checked.stderr, /Must fix findings not answered: P1/);
});

test('P2: rereview checks the review the fix answered, not the latest of another ticket', async () => {
  const at = flow();
  const ticket = (name: string) => {
    const path = join(at.feature, `${name}.md`);
    writeFileSync(path, `# ${name}\n`);
    return path;
  };
  const [a, b] = [ticket('a'), ticket('b')];
  const build = async (path: string) => {
    at.commit(`${String(at.tasks().length)}.txt`);
    await at.ok(['start', 'builder', '--catalog', 'w', '--ticket', path, SELECTION, 'x']);
    at.submitted(IMPLEMENTED);
  };
  await build(a);
  const first = await at.reviewed(CHANGES);
  await at.finding(first);
  await build(b);
  const second = await at.reviewed(CHANGES);
  await at.finding(second);
  await at.ok(['start', 'builder', '--kind', 'fix', '--round', '1', '--catalog', 'w', '--ticket', a, SELECTION, 'x']);
  at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  assert.match(at.specText(), /Refs: \S*02-reviewer\.md;/);
  assert.match(at.specText(), /Prior findings: P1 Must fix;/);
});

test('P3: rereview goes to the Reviewer of the reviewed work, not the latest reviewer terminal', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.ok(RETRO);
  await at.ok(['fix']);
  at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  assert.equal(terminalOf(at, at.last().id), terminalOf(at, review));
});

test('P4: a supplied round must be the next one', async () => {
  const at = flow();
  await failedTwice(at);
  await at.refused(['fix', '--round', '1'], /fix: --round 1 is not the next round 3/);
});

test('P5: the recovery dispatch after a refused worker-start records the processed report', async () => {
  const at = flow();
  const build = await at.built();
  assert.equal((await at.call(REVIEW, { FAKE_FAIL: 'orchestration worker-start' })).status, 1);
  await at.ok(['dispatch', 'x', at.last().id]);
  assert.equal(at.tasks().find(([key]) => key === build)?.[1].processed?.next, 'review');
  await at.refused(REVIEW, /already follows/);
});

test('P7: a Builder retro of the same work does not count as the fix or lend it its terminal', async () => {
  const at = flow();
  const build = await at.built();
  await at.reviewed(CHANGES);
  await at.ok(['start', 'builder', '--kind', 'other', '--catalog', 'w', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'retro']);
  at.submitted(IMPLEMENTED);
  await at.ok(['fix']);
  assert.equal(at.last().kind, 'fix');
  assert.equal(terminalOf(at, at.last().id), terminalOf(at, build));
});

test('P8: round links are bound when the Task is created, not when the spec is written', async () => {
  const at = flow();
  await at.built();
  const judged = async (role: string, kind: string, catalog: string) =>
    await at.ok(['spec', role, '--kind', kind, '--round', '1', '--catalog', catalog, '--goal', GOAL, '--scope', SCOPE, SELECTION, 'planned']);
  const fixSpec = await judged('builder', 'fix', 'w');
  const againSpec = await judged('reviewer', 're-review', 't');
  await at.refused(['task', fixSpec], /task: a fix needs the review it answers/);
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  await at.refused(['task', againSpec], /task: a re-review needs the fix it checks/);
  const fix = await at.ok(['task', fixSpec]);
  await at.ok(['dispatch', 'x', fix]);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding answer P1/);
  await at.ok(['finding', 'answer', 'P1', '--reject', NOT_REACHABLE]);
  at.submitted(IMPLEMENTED);
  await at.ok(['dispatch', 'x', await at.ok(['task', againSpec])]);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding verify P1/);
});

test('P9: a retried build or fix is reviewed again; each Dispatch only once', async () => {
  const at = flow();
  const build = await at.built();
  await at.reviewed(PASS);
  const retried = async (id: string, name: string) => {
    await at.ok(['dispatch', 'x', id]);
    at.commit(name);
    at.submitted(IMPLEMENTED, id);
  };
  await retried(build, 'repair');
  const review = await at.reviewed(CHANGES);
  await at.refused(REVIEW, /already follows/);
  await at.finding(review);
  await at.ok(['fix']);
  const fix = at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  at.submitted(CHANGES);
  await retried(fix, 'repair2');
  await at.ok(['rereview']);
  await at.refused(['rereview'], /already follows/);
});

test('a first review written by hand refuses a fix; a re-review of it keeps the prior Must fix', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed(CHANGES);
  await at.finding(review);
  await at.ok(['fix']);
  await at.ok(['finding', 'answer', 'P1', '--reject', NOT_REACHABLE]);
  const fix = at.submitted(IMPLEMENTED);
  const byHand = ['reviewer', '--catalog', 't', '--goal', GOAL, '--scope', SCOPE, SELECTION, 'by hand'];
  const isFix = new RegExp(`Builder Task ${fix} is a fix; use team rereview`);
  await at.refused(['task', await at.ok(['spec', ...byHand])], isFix);
  await at.refused(['start', ...byHand], isFix);
  await at.ok(['start', ...byHand, '--kind', 're-review', '--round', '1']);
  assert.match(readFileSync(at.last().output, 'utf8'), /team finding verify P1/);
});

test('a review of two builds records both reports as processed', async () => {
  const at = flow();
  const first = await at.built();
  at.commit('two');
  await at.ok(BUILD_ARGS);
  const second = at.submitted(IMPLEMENTED);
  await at.ok(REVIEW);
  const next = (id: string) => at.tasks().find(([key]) => key === id)?.[1].processed?.next;
  assert.deepEqual([next(first), next(second)], ['review', 'review']);
});

test('recovering a review marks the Builder Dispatches it covers, not one that replaced them since', async () => {
  const at = flow();
  const first = await at.built();
  at.commit('two');
  await at.ok(BUILD_ARGS);
  const second = at.submitted(IMPLEMENTED);
  assert.equal((await at.call(REVIEW, { FAKE_FAIL: 'orchestration worker-start' })).status, 1);
  const review = at.last().id;
  await at.ok(['dispatch', 'x', first]);
  at.commit('repair');
  at.submitted(IMPLEMENTED, first);
  await at.ok(['dispatch', 'x', review]);
  const next = () => [first, second].map((id) => at.tasks().find(([key]) => key === id)?.[1].processed?.next);
  assert.deepEqual(next(), [undefined, 'review']);
  await at.ok(REVIEW);
  assert.deepEqual(next(), ['review', 'review']);
});

test('S1: review help names the three-dot range it dispatches', async () => {
  const at = flow();
  assert.match(await at.ok(['review', '--help']), /base\.\.\.HEAD/);
  assert.doesNotMatch(await at.ok(['review', '--help']), /base\.\.HEAD/);
});
