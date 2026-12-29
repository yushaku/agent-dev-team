// The Orca adapter against a fake `orca` that keeps its argv and stdin, and answers as docs/orca-contract.md records.
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { orcaCli } from '../adapters/orca-cli.ts';
import type { Orca } from '../ports/orca.ts';

type Fake = { readonly orca: Orca; readonly args: () => Promise<string[]>; readonly stdin: () => Promise<string> };

async function withOrca(reply: unknown, work: (fake: Fake) => Promise<void>, { exit = 0, reads = true } = {}): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'team-orca-'));
  try {
    const bin = join(dir, 'orca');
    await writeFile(join(dir, 'reply'), JSON.stringify(reply));
    await writeFile(
      bin,
      `#!/bin/sh\nprintf '%s\\n' "$@" > '${dir}/args'\n${reads ? `[ "$2" = task-create ] && cat > '${dir}/stdin'` : ''}\ncat '${dir}/reply'\nexit ${String(exit)}\n`,
    );
    await chmod(bin, 0o755);
    const read = (name: string) => readFile(join(dir, name), 'utf8');
    await work({ orca: orcaCli(bin), args: async () => (await read('args')).trimEnd().split('\n'), stdin: () => read('stdin') });
  } finally {
    await rm(dir, { recursive: true });
  }
}

const local = ['--environment', 'local', '--json'];
const started = { ok: true, result: { dispatchId: 'ctx_1', taskId: 'task_1', workspace: 'repo-1::/w/f' } };

void test('createTask sends the spec on stdin, byte for byte', () =>
  withOrca({ ok: true, result: { taskId: 'task_1', status: 'ready' } }, async ({ orca, args, stdin }) => {
    const spec = `# Tiêu đề\n\n\`$(not run)\` "quoted" 'single'\n${'x'.repeat(200_000)}\n`;
    assert.equal(await orca.createTask('run_1', '01 builder r1: api', spec), 'task_1');
    assert.equal(await stdin(), spec);
    assert.deepEqual(await args(), ['orchestration', 'task-create', '--run', 'run_1', '--task-title', '01 builder r1: api', '--spec-file', '-', ...local]);
  }));

void test('startWorker in a new worktree returns the Dispatch and the path of its workspace', () =>
  withOrca(started, async ({ orca, args }) => {
    const launch = { worktree: { newChild: 'f', baseBranch: 'feat/f' }, agent: 'claude', model: 'sonnet', effort: 'low' };
    assert.deepEqual(await orca.startWorker('run_1', 'task_1', launch), { dispatchId: 'ctx_1', workspace: '/w/f' });
    const worktree = ['--worktree', 'new-child', '--name', 'f', '--base-branch', 'feat/f'];
    const agent = ['--agent', 'claude', '--model', 'sonnet', '--effort', 'low'];
    assert.deepEqual(await args(), ['orchestration', 'worker-start', '--run', 'run_1', '--task', 'task_1', ...worktree, ...agent, ...local]);
  }));

void test('startWorker in an existing worktree, with the model left to the agent', () =>
  withOrca(started, async ({ orca, args }) => {
    await orca.startWorker('run_1', 'task_1', { worktree: { path: '/w/f' }, agent: 'pi' });
    assert.deepEqual((await args()).slice(6), ['--worktree', 'path:/w/f', '--agent', 'pi', ...local]);
  }));

void test('a reply without the ids is an error', async () => {
  const launch = { worktree: { path: '/w' }, agent: 'pi' };
  await withOrca({ ok: true, result: {} }, async ({ orca }) => {
    await assert.rejects(orca.createTask('r', 't', 's'), /orca task-create: no taskId in the reply/);
    await assert.rejects(orca.startWorker('r', 't', launch), /orca worker-start: no dispatchId in the reply/);
  });
  await withOrca({ ok: true, result: { dispatchId: 'd', workspace: '/w' } }, ({ orca }) =>
    assert.rejects(orca.startWorker('r', 't', launch), /workspace "\/w" is not <repoId>::<path>/),
  );
});

void test('a failing call shows what Orca printed, also when it left the spec unread', () =>
  withOrca(
    { ok: false, error: { code: 'no_run', message: 'use run-list' } },
    async ({ orca }) => {
      await assert.rejects(orca.createTask('r', 't', 'x'.repeat(200_000)), /orca task-create failed: [^]*use run-list/);
    },
    { exit: 1, reads: false },
  ));
