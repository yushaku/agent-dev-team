import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from '../../orca-plugin/ledger/dashboard.ts';
import { NO_REPO } from '../../orca-plugin/ledger/metadata.ts';
import type { DashboardData } from '../../orca-plugin/ledger/protocol.ts';
import type { UsageProject, UsageRange, UsageSnapshot } from './protocol.ts';

function date(value: string): Date {
  const day = new Date(`${value}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(day.getTime()) || day.getDate() !== Number(value.slice(8))) {
    throw new Error('Ngày phải đúng định dạng YYYY-MM-DD.');
  }
  return day;
}

function byProject({ sessions, orca }: DashboardData): UsageProject[] {
  type Task = { id: string; title: string; tokens: number; sessions: Set<string> };
  const runs = new Map(orca.runs.map((run) => [run.id, run]));
  const projects = new Map<string, Map<string, Task>>();
  for (const row of sessions) {
    if (row.total <= 0) {
      continue;
    }
    const run = row.run_id ? runs.get(row.run_id) : undefined;
    const repo = run?.repo ?? row.repo;
    const tasks = projects.get(repo) ?? new Map<string, Task>();
    projects.set(repo, tasks);
    const id = row.run_id ? `run:${row.run_id}` : `folder:${row.worktree}`;
    const folder = row.worktree === '(main)' ? 'Phiên lẻ ở thư mục gốc' : `Phiên lẻ · ${row.worktree === '?' ? 'Không rõ thư mục' : row.worktree}`;
    const title = row.run_id ? run?.objective || `Run ${row.run_id}` : folder;
    const task = tasks.get(id) ?? { id, title, tokens: 0, sessions: new Set<string>() };
    task.tokens += row.total;
    task.sessions.add(JSON.stringify([row.agent, row.session_id]));
    tasks.set(id, task);
  }
  return [...projects]
    .map(([repo, groups]) => {
      const tasks = [...groups.values()].map((task) => ({ ...task, sessions: task.sessions.size })).sort((a, b) => b.tokens - a.tokens);
      return { name: repo === NO_REPO ? 'Ngoài project' : repo, tokens: tasks.reduce((sum, task) => sum + task.tokens, 0), tasks };
    })
    .sort((a, b) => b.tokens - a.tokens);
}

/** Read the existing usage projection without opening the archive or owning the ingest process. */
export function readUsage({ start, end }: UsageRange): UsageSnapshot {
  date(start);
  const last = date(end);
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
  if (days < 1) {
    throw new Error('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
  }
  last.setDate(last.getDate() + 1);
  const path = join(process.env['AGENT_LEDGER_HOME'] || join(homedir(), '.agents/ledger'), 'ledger.sqlite');
  if (!existsSync(path)) {
    return { available: false, projects: [] };
  }
  using db = new DatabaseSync(path, { readOnly: true, timeout: 3000 });
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'dashboard_sessions'").get()) {
    return { available: false, projects: [] };
  }
  db.exec('BEGIN');
  const result = byProject(build({ db }, days, Date.now() / 1000, (last.getTime() - 1) / 1000));
  db.exec('COMMIT');
  return { available: true, projects: result };
}
