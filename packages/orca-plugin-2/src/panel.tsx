// One Run at a time, picked from the store's Runs and kept fresh while the panel is visible.
import { atom, EmptyState, KeyValue, plugin, read, Select, set, Stack, Table, Text, type PanelContext } from 'orca';
import { Rounds, TicketUsage, Timeline, WorkerTime } from './charts.tsx';
import { cost, count, duration, notCounted, tokens } from './format.ts';
import type { ProjectFailure, ProjectTotals, RunDetail, RunKey, RunSummary } from './protocol.ts';

const REFRESH_MS = 5000;

const runs = atom<RunSummary[] | null>(null);
const projects = atom<ProjectTotals[]>([]);
/** The picked Run's key; empty follows the newest. */
const picked = atom('');
const detail = atom<RunDetail | null>(null);
const failure = atom('');
const unreadable = atom<ProjectFailure[]>([]);

const keyOf = ({ project, feature, runId }: RunKey): string => JSON.stringify([project, feature, runId]);
const nameOf = (path: string): string => path.split('/').at(-1) ?? path;

function shown(): RunSummary | undefined {
  const list = read(runs) ?? [];
  return list.find((run) => keyOf(run) === read(picked)) ?? list[0];
}

/** An answer for a Run no longer shown is dropped. */
async function load(): Promise<void> {
  const run = shown();
  if (!run) {
    set(detail, null);
    return;
  }
  const { project, feature, runId } = run;
  const answer = await plugin.request('telemetry.run', { project, feature, runId });
  const now = shown();
  if (now && keyOf(now) === keyOf(run)) {
    set(detail, answer);
  }
}

async function attempt(work: () => Promise<void>): Promise<void> {
  try {
    await work();
    set(failure, '');
  } catch (error) {
    set(failure, error instanceof Error ? error.message : String(error));
  }
}

const refresh = () =>
  attempt(async () => {
    const answer = await plugin.request('telemetry.runs');
    set(runs, answer.runs);
    set(projects, answer.projects);
    set(unreadable, answer.failed);
    await load();
  });

function pick(key: string): void {
  set(picked, key);
  set(detail, null);
  void attempt(load);
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('telemetry.changed', () => void refresh()));
  const timer = setInterval(() => {
    if (read(ctx.visible)) {
      void refresh();
    }
  }, REFRESH_MS);
  ctx.signal.addEventListener('abort', () => {
    clearInterval(timer);
  });
  void refresh();
}

const totalsOf = (run: RunSummary) => [
  { label: 'State', value: run.running ? 'running' : 'closed' },
  { label: 'Elapsed', value: duration(run.endMs - run.startMs) },
  { label: 'Worker time', value: duration(run.workerMs) },
  { label: 'Tokens', value: tokens(run.usage.tokens) },
  { label: 'Cost', value: cost(run.usage.costUsd) },
  ...(run.usage.unknown ? [{ label: 'Not fully counted', value: count(run.usage.unknown, 'dispatch', 'dispatches') }] : []),
];

function Projects() {
  return (
    <Table
      label="Project totals"
      columns={[
        { key: 'project', label: 'Project' },
        { key: 'runs', label: 'Runs', align: 'end', hideBelow: 'sm' },
        { key: 'time', label: 'Worker time', align: 'end', hideBelow: 'md' },
        { key: 'tokens', label: 'Tokens', align: 'end' },
        { key: 'cost', label: 'Cost', align: 'end' },
      ]}
      rows={read(projects).map((p) => ({
        key: p.project,
        cells: {
          project: nameOf(p.project),
          runs: p.runs,
          time: duration(p.workerMs),
          tokens: tokens(p.usage.tokens),
          cost: [cost(p.usage.costUsd), notCounted(p.usage)].filter(Boolean).join(', '),
        },
      }))}
    />
  );
}

function Charts() {
  const run = read(detail);
  if (!run) {
    return <Text muted>Loading the Run</Text>;
  }
  return (
    <Stack gap="lg">
      <KeyValue label="Run totals" items={totalsOf(run.run)} />
      <Timeline detail={run} />
      <WorkerTime tickets={run.tickets} />
      <Rounds tickets={run.tickets} />
      <TicketUsage tickets={run.tickets} />
    </Stack>
  );
}

function Body() {
  const list = read(runs);
  if (list === null) {
    return read(failure) ? null : <Text muted>Loading Runs</Text>;
  }
  const run = shown();
  if (!run) {
    return <EmptyState title="No Run recorded yet" description="Runs show here once the team CLI records one." icon="activity" />;
  }
  return (
    <Stack gap="lg">
      <Select
        label="Run"
        value={keyOf(run)}
        options={list.map((r) => ({ value: keyOf(r), label: `${r.feature} ${r.runId}, ${nameOf(r.project)}${r.running ? ', running' : ''}` }))}
        onChange={pick}
      />
      <Charts />
      <Projects />
    </Stack>
  );
}

export default function Panel() {
  const error = read(failure);
  return (
    <Stack gap="md">
      {error ? <Text tone="danger">{error}</Text> : null}
      {read(unreadable).map((failed) => (
        <Text key={failed.project} tone="danger">
          {`Cannot read ${failed.project}: ${failed.error}`}
        </Text>
      ))}
      <Body />
    </Stack>
  );
}
