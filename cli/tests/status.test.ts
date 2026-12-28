import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_ARGS, each, flow, REVIEW, test } from './fixture.ts';

type Flow = ReturnType<typeof flow>;
type Status = { stage: string; next: string; warnings: string[] };

const IMPLEMENTED = 'implemented';
const CHANGES = 'changes requested';
const IN_REVIEW = 'in review';
const SELECTION = '--selection';

const listed = (at: Flow) => ({ FAKE_TASKS: JSON.stringify(at.tasks().map(([id]) => ({ id, status: 'completed' }))) });
const status = async (at: Flow) => JSON.parse((await at.call(['status', '--json'], listed(at))).stdout) as Status;
const stageIs = async (at: Flow, stage: string, next: RegExp) => {
  const got = await status(at);
  assert.equal(got.stage, stage);
  assert.match(got.next, next);
};
/** Runs the `team ...` command status printed, with its placeholders filled in. */
const follow = (at: Flow, next: string, fill: Record<string, string> = {}) => {
  const words: string[] = next.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  const args = words.slice(1).map((word) => word.replaceAll(/^["']|["']$/g, ''));
  return at.ok(args.map((word) => fill[word] ?? word));
};
const NEW_WORK = { '<alias>': 'w', '<why>': 'x' };

const close = (at: Flow) => {
  const state = at.state();
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, closed: { at: 'now' } }));
};

test('the role tier settles a catalog alias of several tiers, --tier wins, an alias outside it is refused', async () => {
  const at = flow();
  const file = join(at.repo, '.team/config.yaml');
  writeFileSync(file, readFileSync(file, 'utf8').replace('top: [t]', 'top: [t, both]'));
  appendFileSync(file, '  roles:\n    builder: {tier: work}\n    reviewer: {tier: top}\n    support-engineer: {tier: none}\n');
  const tier = () => /^Routing: \{"tier":"(\w+)"/m.exec(at.specText())?.[1];
  const work = ['--goal', 'g', '--scope', 's', SELECTION, 'x'];
  await at.refused(['spec', 'support-engineer', '--catalog', 'both', ...work], /both is in tiers fast,work,top; pass --tier/);
  await at.ok(['spec', 'builder', '--catalog', 'both', '--tier', 'fast', ...work]);
  at.commit('one');
  await at.ok(['start', 'builder', '--catalog', 'both', ...work]);
  assert.equal(tier(), 'work');
  at.submitted(IMPLEMENTED);
  await at.ok(['review', '--catalog', 'both']);
  assert.equal(tier(), 'top');
  at.submitted(CHANGES);
  await at.ok(['fix']);
  assert.equal(tier(), 'work');
  at.submitted(IMPLEMENTED);
  await at.ok(['rereview']);
  assert.equal(tier(), 'top');
});

test('the next build after a pass review records that review as processed; a failed review stays', async () => {
  const at = flow();
  await at.built();
  const review = await at.reviewed('blocked');
  await at.ok(BUILD_ARGS);
  assert.match((await status(at)).warnings.join('\n'), /02-reviewer\.md/);
  at.submitted(IMPLEMENTED);
  const second = await at.reviewed('pass');
  await at.ok(BUILD_ARGS);
  const processed = (id: string) => at.tasks().find(([key]) => key === id)?.[1].processed?.next;
  assert.equal(processed(second), 'next build');
  assert.equal(processed(review), undefined);
  assert.doesNotMatch((await status(at)).warnings.join('\n'), /04-reviewer\.md/);
});

test('status prints the stage and the next command from run.json', async () => {
  const at = flow();
  await stageIs(at, 'planning', /^team gate x open gate1 /);
  await follow(at, (await status(at)).next);
  await stageIs(at, 'planning', /^team gate x resolve gate1 /);
  await follow(at, (await status(at)).next, { '<answer>': 'go' });
  await stageIs(at, 'planning', /^team start x builder /);
  at.commit('one');
  await at.ok(BUILD_ARGS);
  await stageIs(at, 'building', /^team read x task_/);
  at.submitted('blocked');
  await stageIs(at, 'building', /^team retry x task_/);
  at.submitted(IMPLEMENTED);
  await stageIs(at, 'building', /^team review x /);
  await at.ok(REVIEW);
  await stageIs(at, IN_REVIEW, /^team read x task_/);
  at.submitted(CHANGES);
  await stageIs(at, IN_REVIEW, /^team fix x$/);
  await at.ok(['fix']);
  await stageIs(at, 'fix round 1', /^team read x task_/);
  at.submitted(IMPLEMENTED);
  await stageIs(at, 'fix round 1', /^team rereview x$/);
  await at.ok(['rereview']);
  at.submitted('pass');
  await stageIs(at, IN_REVIEW, /^team accept x/);
  await at.ok(['accept']);
  await stageIs(at, 'Gate 2 pending', /^team gate x resolve gate2 /);
  const table = await at.call(['status'], listed(at));
  assert.match(table.stdout, /^stage: Gate 2 pending\nnext: team gate x resolve gate2 /m);
  await follow(at, (await status(at)).next, { '<answer>': 'accepted' });
  await stageIs(at, 'Gate 2 resolved', /^team close x .*accepted/);
  close(at);
  await stageIs(at, 'closed', /^-$/);
});

test('the init handoff carries no Stage or Next line and points to team status', async () => {
  const at = flow();
  await at.ok(['init', 'y', '--objective', 'o']);
  const handoff = readFileSync(join(at.repo, '.team/y/handoff.md'), 'utf8');
  assert.doesNotMatch(handoff, /Stage:|Next:/);
  assert.match(handoff, /`team status y`/);
});

test('the default title is the role and the first clause, cut at a word with an ellipsis', async () => {
  const at = flow();
  const title = async (goal: string) => {
    await at.ok(['start', 'builder', '--catalog', 'w', '--goal', goal, '--scope', 's', SELECTION, 'x']);
    return at.last().title;
  };
  assert.equal(await title('Export reverse(s) from src/strings.js. Then add a test'), 'builder: Export reverse(s) from src/strings.js');
  assert.equal(await title('Ship export; add docs'), 'builder: Ship export');
  assert.equal(
    await title('Export reverse(s) from src/strings.js that reverses a string by code points and not by units'),
    'builder: Export reverse(s) from src/strings.js that reverses a string by code…',
  );
});

test('task, dispatch and start take a spec absolute, relative to cwd or as a file name in specs/', async () => {
  const at = flow();
  const spec = () => at.ok(['spec', 'builder', '--catalog', 'w', '--goal', 'g', '--scope', 's', SELECTION, 'x']);
  const forms = (path: string) => [path, path.slice(at.repo.length + 1), path.slice(path.lastIndexOf('/') + 1)];
  await each([0, 1, 2], async (i) => {
    const made = await spec();
    const id = await at.ok(['task', forms(made)[i] ?? '']);
    await at.ok(['dispatch', 'x', forms(made)[i] ?? '']);
    assert.equal(at.last().id, id);
    assert.equal(at.last().dispatches.length, 1);
  });
  const made = await spec();
  await at.ok(['start', forms(made)[2] ?? '']);
  assert.equal(at.last().spec, made);
  await at.refused(['task', '99-builder.md'], /spec 99-builder\.md not found/);
  await at.refused(['dispatch', 'x', '99-builder.md'], /99-builder\.md not in run\.json/);
  await at.refused(['dispatch', 'x', forms(await spec())[2] ?? ''], /no Task for /);
});

test('a single-holder alias outside the role tier is refused without --tier', async () => {
  const at = flow();
  appendFileSync(join(at.repo, '.team/config.yaml'), '  roles:\n    builder: {tier: work}\n');
  const spec = ['spec', 'builder', '--catalog', 't', '--goal', 'g', '--scope', 's', SELECTION, 'x'];
  await at.refused(spec, /t is in tiers top; pass --tier \(models\.roles\.builder\.tier is work\)/);
  await at.ok([...spec, '--tier', 'top']);
});

test('a round Task whose worker never started is dispatched, not created again', async () => {
  const at = flow();
  at.commit('one');
  await at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  const failing = { FAKE_FAIL: 'orchestration worker-start' };
  const resumed = async (command: string[], next: RegExp) => {
    assert.equal((await at.call(command, failing)).status, 1);
    const ready = at.last().id;
    const got = await status(at);
    assert.match(got.next, next);
    await follow(at, got.next);
    assert.equal(at.last().id, ready);
    assert.equal(at.last().dispatches.length, 1);
  };
  await resumed(REVIEW, /^team dispatch x task_\d+$/);
  at.submitted(CHANGES);
  await resumed(['fix'], /^team dispatch x task_\d+ --reuse builder$/);
  at.submitted(IMPLEMENTED);
  await resumed(['rereview'], /^team dispatch x task_\d+ --reuse reviewer$/);
});

test('the start commands status suggests run as printed', async () => {
  const at = flow();
  const ticket = join(at.feature, 'issues', '01-export.md');
  mkdirSync(join(at.feature, 'issues'), { recursive: true });
  writeFileSync(ticket, '# export\n');
  at.commit('one');
  await at.ok(['start', 'builder', '--catalog', 'w', '--ticket', ticket, SELECTION, 'x']);
  at.submitted('partial');
  await follow(at, (await status(at)).next.split(' (')[0] ?? '', NEW_WORK);
  at.submitted(IMPLEMENTED);
  await at.reviewed('inconclusive');
  // A restart would lose the review target: no command.
  assert.equal((await status(at)).next, '-');
  at.submitted('pass');
  const { next } = await status(at);
  await follow(at, /tickets left: (.*)\)$/.exec(next)?.[1] ?? '', { ...NEW_WORK, '<next>': ticket });
  assert.equal(at.last().role, 'builder');
});

test('a QC Task never hides later rounds, and its submit command runs as printed', async () => {
  const at = flow();
  const solo = await at.call(['solo', 'x', '--role', 'qc', '--goal', 'smoke'], { ORCA_PANE_KEY: 'pane-1', ORCA_TERMINAL_HANDLE: 'term_me' });
  assert.equal(solo.status, 0, solo.stderr);
  const { report } = JSON.parse(solo.stdout) as { report: string };
  const got = await status(at);
  assert.equal(got.stage, 'qc');
  const filled = readFileSync(report, 'utf8').replaceAll(/^FILL:.*$/gm, 'checked');
  writeFileSync(report, filled.replace(/^## Findings\n.*$/m, '## Findings\nQ1'));
  await follow(at, got.next, { '<ship|fix first|needs human|blocked>': 'ship' });
  await stageIs(at, 'qc done', /^-$/);
  // A first Builder whose worker never started must not be closed over.
  assert.equal((await at.call(BUILD_ARGS, { FAKE_FAIL: 'orchestration worker-start' })).status, 1);
  await stageIs(at, 'qc done', /^-$/);
  at.commit('one');
  await at.ok(BUILD_ARGS);
  at.submitted(IMPLEMENTED);
  await stageIs(at, 'building', /^team review x /);
});

test('an ordinary support Task is titled by its role and goal', async () => {
  const at = flow();
  await at.ok(['start', 'support-engineer', '--catalog', 'w', '--goal', 'Trace events', '--scope', 's', SELECTION, 'x']);
  assert.equal(at.last().title, 'support-engineer: Trace events');
});

test('a bare spec name is the spec in specs/ even when cwd holds a file of that name', async () => {
  const at = flow();
  const made = await at.ok(['spec', 'builder', '--catalog', 'w', '--goal', 'g', '--scope', 's', SELECTION, 'x']);
  const name = made.slice(made.lastIndexOf('/') + 1);
  writeFileSync(join(at.repo, name), 'unrelated\n');
  await at.refused(['task', `./${name}`], /was not written by team spec/);
  await at.ok(['task', name]);
  await at.ok(['dispatch', 'x', name]);
});

test('paths with a space are quoted in the printed commands', async () => {
  const at = flow();
  const solo = await at.call(['solo', 'qc examples', '--role', 'qc', '--goal', 'smoke'], { ORCA_PANE_KEY: 'pane-1', ORCA_TERMINAL_HANDLE: 'term_me' });
  assert.equal(solo.status, 0, solo.stderr);
  const { report } = JSON.parse(solo.stdout) as { report: string };
  const { next } = JSON.parse((await at.call(['status', 'qc examples', '--json'])).stdout) as Status;
  assert.match(next, /^team submit '[^']*qc examples[^']*' /);
  writeFileSync(
    report,
    readFileSync(report, 'utf8')
      .replaceAll(/^FILL:.*$/gm, 'checked')
      .replace(/^## Findings\n.*$/m, '## Findings\nQ1'),
  );
  await follow(at, next, { '<ship|fix first|needs human|blocked>': 'ship' });
});
