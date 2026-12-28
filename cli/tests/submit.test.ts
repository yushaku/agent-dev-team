import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { each, scratchRun, taskRecord, team, test } from './fixture.ts';

const SUBMIT = 'submit';
const CHECK = '--check';
const FROM = '--from';
const SESSION = 'orca_session_id:x';
const REVIEW = 'task_r';
const BUILD = 'task_b';
const QC = 'task_q';
const SUPPORT = 'task_s';
const CHANGES = 'changes requested';
const VERDICT = '--verdict';
const PARTIAL = '--partial';
const SUPPORT_ROLE = 'support-engineer';
const SEVERITY = '--severity';
const LOCATION = '--location';
const PLAIN = '## Result\nx\n## Evidence\nx\n';
const TICKET_A = '/t/issues/01-a.md';
const TICKET_B = '/t/issues/02-b.md';

function run() {
  const at = scratchRun();
  appendFileSync(join(at.repo, '.git/info/exclude'), '.team\n');
  const file = join(at.feature, 'run.json');
  const record = (id: string, role: string, kind: string) => ({ [id]: { ...taskRecord(role, kind), output: join(at.feature, 'reports', `${id}.md`) } });
  const tasks = {
    ...record(REVIEW, 'reviewer', 'review'),
    ...record(BUILD, 'builder', 'build'),
    ...record(QC, 'qc', 'qc'),
    ...record(SUPPORT, SUPPORT_ROLE, 'other'),
  };
  writeFileSync(file, JSON.stringify({ ...at.state(), tasks }));
  mkdirSync(join(at.feature, 'reports'));
  const report = (role: string, id: string, body: string) => {
    const path = join(at.feature, 'reports', `${id}.md`);
    const head = `<!-- team skeleton -->\nRole: ${role}\nRun: run_1\nTask: ${id}\nDispatch: ctx_1\nWorkspace: ${at.repo} (branch main)\nRevision: set by team submit\n\n`;
    writeFileSync(path, head + body);
    return path;
  };
  const review = (result = 'main...HEAD') => report('reviewer', REVIEW, `## Result\n${result}\n## Evidence\nx\n## Standards\nfilled\n## Spec\nfilled\n`);
  const build = (result = 'Added it.') => report('builder', BUILD, `## Result\n${result}\n## Evidence\nx\n## Leftovers\nOPTIONAL: risks.\n`);
  const add = async (severity: string, axis = 'spec') =>
    await at.ok(['finding', 'add', '--task', REVIEW, '--axis', axis, SEVERITY, severity, LOCATION, 'a.ts:1', 'two\nlines']);
  const stored = (id: string) => (at.state().tasks as Record<string, { verdict?: string; reason?: string }>)[id] ?? {};
  const body = (path: string) => readFileSync(path, 'utf8');
  /** Refused, and neither run.json nor the report changed. */
  const refused = async (args: string[], path: string, message: RegExp) => {
    const before = body(path);
    await at.refused([SUBMIT, path, FROM, SESSION, ...args], message);
    assert.equal(body(path), before);
  };
  const submit = async (path: string, ...args: string[]) => await at.ok([SUBMIT, path, FROM, SESSION, ...args]);
  return { ...at, report, review, build, add, stored, body, refused, submit };
}

test('a Reviewer report gets its findings from the records and a computed verdict', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  const path = at.review();
  await at.submit(path);
  assert.equal(at.stored(REVIEW).verdict, 'pass');
  assert.match(at.body(path), /## Result\npass\.\nmain\.\.\.HEAD\n/);
  assert.match(at.body(path), /## Standards\nNo findings\.\n## Spec\nNo findings\.\n/);
});

test('an open or unverified Must fix is changes requested; a hand edit changes no stored verdict', async () => {
  const at = run();
  await at.add('should', 'standards');
  await at.add('must');
  const path = at.review();
  await at.submit(path);
  assert.equal(at.stored(REVIEW).verdict, CHANGES);
  assert.match(at.body(path), /## Standards\n- S1 Should fix\. a\.ts:1: two lines\n## Spec\n- P1 Must fix\. a\.ts:1: two lines\n/);
  writeFileSync(path, at.body(path).replace(/- P1 .*/, 'No findings.'));
  assert.equal(at.stored(REVIEW).verdict, CHANGES);
  await at.ok(['finding', 'answer', 'P1', '--reject', 'no']);
  await at.submit(path);
  assert.equal(at.stored(REVIEW).verdict, CHANGES);
  assert.match(at.body(path), /- P1 Must fix\. a\.ts:1: two lines \(rejected: no; not verified\)/);
});

test('a typed pass and a flag of another role are refused; blocked and inconclusive are flags', async () => {
  const at = run();
  await at.refused([], at.review('pass. main...HEAD'), /## Result starts with a verdict word/);
  await at.refused([VERDICT, 'pass'], at.review(), /--verdict is not a reviewer flag/);
  await at.refused(['--blocked', 'a', '--inconclusive', 'b'], at.review(), /one of/);
  await at.refused(['--blocked', '  '], at.review(), /--blocked needs a reason/);
  await at.refused([], at.review(), /pass needs a green verify at HEAD/);
  const path = at.review();
  await at.submit(path, '--inconclusive', 'no diff');
  assert.deepEqual([at.stored(REVIEW).verdict, at.stored(REVIEW).reason], ['inconclusive', 'no diff']);
  assert.match(at.body(path), /## Result\ninconclusive\. no diff\nmain/);
});

test('--check stores nothing and leaves the draft; a finding after a real submit is refused', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  const path = at.review();
  const draft = at.body(path);
  assert.match(await at.ok([SUBMIT, path, CHECK]), /report ok: reviewer, pass/);
  assert.equal(at.body(path), draft);
  assert.equal(at.stored(REVIEW).verdict, undefined);
  await at.add('should');
  await at.submit(path);
  const late = await at.call(['finding', 'add', '--task', REVIEW, '--axis', 'spec', SEVERITY, 'must', LOCATION, 'a:1', 't']);
  assert.match(late.stderr, /task_r is already submitted/);
  assert.equal((await at.ok(['finding', 'list'])).split('\n').length, 1);
});

test('a Builder is implemented only on a clean tree, a green verify and no open Must fix', async () => {
  const at = run();
  const path = at.build();
  await at.refused([], path, /needs a green verify at HEAD/);
  await at.ok(['verify', 'x']);
  writeFileSync(join(at.repo, 'stray'), '');
  await at.refused([], path, /uncommitted changes in .*: stray/);
  await at.refused([PARTIAL, ''], path, /--partial needs a reason/);
  await at.submit(path, PARTIAL, 'one left');
  assert.equal(at.stored(BUILD).verdict, 'partial');
});

test('a green verify counts only for the commands.verify it ran', async () => {
  const at = run();
  const path = at.build();
  await at.ok(['verify', 'x']);
  await at.ok([SUBMIT, path, CHECK]);
  const config = join(at.repo, '.team/config.yaml');
  writeFileSync(config, at.body(config).replace('verify: ["true"]', 'verify: ["true", "test -d ."]'));
  await at.refused([], path, /needs a green verify at HEAD/);
});

test('a Builder with an unanswered Must fix is refused until it is answered', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  const review = withFacts(at, REVIEW, 'reviewer', 'review');
  await at.add('must');
  assert.ok(review);
  withFacts(at, BUILD, 'builder', 'fix', [], answering(REVIEW));
  const path = at.build();
  await at.refused([], path, /Must fix findings not answered: P1/);
  await at.ok(['finding', 'answer', 'P1', '--reject', 'no']);
  await at.submit(path);
  assert.equal(at.stored(BUILD).verdict, 'implemented');
  assert.match(at.body(path), /## Result\nimplemented\.\nAdded it\.\n## Evidence\nx\n$/);
  await at.submit(path);
  assert.match(at.body(path), /## Result\nimplemented\.\nAdded it\.\n/);
});

test('QC and Support Engineer pass the verdict word, from their own list', async () => {
  const at = run();
  const qc = at.report('qc', QC, '## Result\nlogin\n## Evidence\nx\n## Findings\nQ1\n');
  await at.refused([], qc, /--verdict required \(ship, fix first, needs human, blocked\)/);
  await at.refused([VERDICT, 'confirmed'], qc, /--verdict confirmed is not one of/);
  await at.refused([PARTIAL, 'x'], qc, /--partial is not a qc flag/);
  await at.submit(qc, VERDICT, 'fix first');
  assert.equal(at.stored(QC).verdict, 'fix first');
  const support = at.report(SUPPORT_ROLE, SUPPORT, '## Result\ny\n## Evidence\nx\n');
  await at.refused([VERDICT, 'ship'], support, /--verdict ship is not one of confirmed/);
  await at.submit(support, VERDICT, 'not reproduced');
  assert.equal(at.stored(SUPPORT).verdict, 'not reproduced');
});

test('submit refuses FILL lines, an empty Evidence and a report that is not the Task of its role', async () => {
  const at = run();
  await at.refused([], at.build('FILL: x'), /unfilled FILL lines: 10/);
  await at.refused([], at.report('builder', BUILD, '## Result\nx\n## Evidence\n'), /## Evidence is empty/);
  await at.refused([], at.report('builder', REVIEW, '## Result\nx\n## Evidence\ny\n'), /task_r is not a builder Task/);
  await at.refused(['--summary', 'FILL: x'], at.build(), /--summary starts with FILL:/);
});

/** The work and stored link of a round Task that answers review `id`. */
const answering = (review: string, ticket = TICKET_A) => ({ ticket, links: { review } });

/** Stores facts on a Task: its report path, the Refs and the work (ticket, else goal) it was written with. */
const withFacts = (at: ReturnType<typeof run>, id: string, role: string, kind: string, refs: string[] = [], work: object = { ticket: TICKET_A }) => {
  const state = at.state();
  const record = { ...taskRecord(role, kind), refs, output: join(at.feature, 'reports', `${id}.md`), ...work };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify({ ...state, tasks: { ...(state.tasks as object), [id]: record } }));
  return record.output;
};

test('a Ref to another ticket review changes no first review and no Builder proof', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  const first = withFacts(at, REVIEW, 'reviewer', 'review');
  await at.add('must');
  const b = { ticket: TICKET_B };
  withFacts(at, 'task_r2', 'reviewer', 'review', [first], b);
  const other = at.report('reviewer', 'task_r2', PLAIN);
  await at.submit(other);
  assert.equal(at.stored('task_r2').verdict, 'pass');
  assert.match(at.body(other), /## Spec\nNo findings\.\n/);
  withFacts(at, BUILD, 'builder', 'fix', [other, first], answering('task_r2', TICKET_B));
  await at.submit(at.build());
  assert.equal(at.stored(BUILD).verdict, 'implemented');
});

test('a fix and a re-review answer the reviews their stored links lead back to; a first review does not', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  withFacts(at, REVIEW, 'reviewer', 'review');
  await at.add('must');
  withFacts(at, BUILD, 'builder', 'fix', [], answering(REVIEW));
  await at.refused([], at.build(), /Must fix findings not answered: P1/);
  const reviewed = async (id: string, kind: string, prior?: string) => {
    withFacts(at, id, 'reviewer', kind, [], prior ? answering(prior) : { ticket: TICKET_A });
    await at.submit(at.report('reviewer', id, PLAIN));
    return at.stored(id).verdict;
  };
  // P1 comes along through the first re-review into the second.
  assert.equal(await reviewed('task_rr', 're-review', REVIEW), CHANGES);
  assert.equal(await reviewed('task_rr2', 're-review', 'task_rr'), CHANGES);
  assert.equal(await reviewed('task_r3', 'review'), 'pass');
});

test('a fix owes only the review it links: the same ticket or a Ref alone is no link', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  const review = withFacts(at, REVIEW, 'reviewer', 'review');
  await at.add('must');
  withFacts(at, BUILD, 'builder', 'fix', [review]);
  await at.submit(at.build());
  withFacts(at, BUILD, 'builder', 'fix', [], answering(REVIEW));
  await at.refused([], at.build(), /Must fix findings not answered: P1/);
});

test('a reason is stored as given, line breaks included, and shown on one line', async () => {
  const at = run();
  await each(['first\nsecond', 'first\r\nsecond'], async (reason) => {
    const path = at.build();
    await at.submit(path, `--partial=${reason}`);
    assert.equal(at.stored(BUILD).reason, reason);
    await at.submit(path, `--partial=${reason}`);
    assert.match(at.body(path), /## Result\npartial\. first second\nAdded it\.\n/);
  });
});

test('a redispatched Task takes findings and a report of its new Dispatch only', async () => {
  const at = run();
  await at.ok(['verify', 'x']);
  withFacts(at, REVIEW, 'reviewer', 'review');
  const state = at.state() as { tasks: Record<string, object> };
  const routing = { tier: 'top', catalog: 't', agent: 'codex', model: 'm', effort: 'high' };
  state.tasks[REVIEW] = { ...state.tasks[REVIEW], routing };
  writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
  await at.submit(at.review());
  await at.ok(['dispatch', REVIEW]);
  const archived = join(at.feature, 'reports', `${REVIEW}-ctx_1.md`);
  await at.refused([], archived, /task_r-ctx_1\.md is not the report of task_r/);
  await at.refused([], at.review(), /Dispatch ctx_1 of task_r was replaced by ctx_\d+/);
  assert.equal(await at.add('must'), 'P1');
  assert.equal(at.stored(REVIEW).verdict, undefined);
});

test('a gate opened while a real submit runs keeps both writes', async () => {
  const at = run();
  const path = at.build();
  const gate = spawn(team, ['gate', 'open', 'gate1', '--task', BUILD, '--material', 'a'], {
    cwd: at.repo,
    env: { ...at.vars, FAKE_SLEEP: '1', FAKE_TASKS: JSON.stringify([{ id: BUILD, status: 'completed' }]) },
  });
  const exit = once(gate, 'exit');
  const deadline = Date.now() + 20_000;
  const orcaCalled = async (): Promise<void> => {
    if (!existsSync(at.vars.MARKER) && Date.now() < deadline) {
      await delay(20);
      await orcaCalled();
    }
  };
  await orcaCalled();
  await at.submit(path, PARTIAL, 'x');
  assert.deepEqual(await exit, [0, null]);
  assert.equal(at.stored(BUILD).verdict, 'partial');
  assert.equal((at.state().gates as unknown[]).length, 1);
});

test('evidence quoting the skeleton marker and a verdict line is kept', async () => {
  const at = run();
  const quoted = '<!-- team skeleton: replace every FILL line -->\nimplemented.\n## Result quoted';
  const path = at.report('builder', BUILD, `## Result\nAdded it.\n## Evidence\n${quoted.replace('## ', '> ## ')}\n`);
  await at.submit(path, PARTIAL, 'x');
  await at.submit(path, PARTIAL, 'x');
  assert.ok(at.body(path).includes(`## Evidence\n${quoted.replace('## ', '> ## ')}\n`));
});

test('dispatch hints name only the findings of the review answered, and the command a QC report finishes with', async () => {
  const at = run();
  const first = withFacts(at, REVIEW, 'reviewer', 'review');
  await at.add('must');
  const hinted = async (id: string, role: string, refs: string[], work: object = { ticket: TICKET_A }) => {
    const output = withFacts(at, id, role, 'fix', refs, work);
    const state = at.state() as { tasks: Record<string, object> };
    const routing = { tier: 'work', catalog: 'w', agent: 'codex', model: 'm', effort: 'low' };
    state.tasks[id] = { ...state.tasks[id], routing };
    writeFileSync(join(at.feature, 'run.json'), JSON.stringify(state));
    await at.ok(['dispatch', id]);
    return at.body(output);
  };
  assert.match(await hinted(BUILD, 'builder', [], answering(REVIEW)), /OPTIONAL: P1 must fix/);
  assert.doesNotMatch(await hinted('task_b2', 'builder', [first], { ticket: TICKET_B }), /P1/);
  assert.match(await hinted(QC, 'qc', []), /submit \S+ --verdict "<word>" -->/);
  assert.match(await hinted(SUPPORT, SUPPORT_ROLE, []), /submit \S+ --verdict "<word>" -->/);
});
