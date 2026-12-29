// The Runs the store holds, kept fresh while the panel is visible. Charts come on top of the same requests.
import { atom, plugin, read, set, Stack, Table, Text, type PanelContext } from 'orca';
import type { ProjectFailure, RunSummary } from './protocol.ts';

const REFRESH_MS = 5000;

const runs = atom<RunSummary[] | null>(null);
const failure = atom('');
const unreadable = atom<ProjectFailure[]>([]);

async function refresh(): Promise<void> {
  try {
    const answer = await plugin.request('telemetry.runs');
    set(runs, answer.runs);
    set(unreadable, answer.failed);
    set(failure, '');
  } catch (error) {
    set(failure, error instanceof Error ? error.message : String(error));
  }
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

const rows = (list: RunSummary[]) =>
  list.map((run) => ({
    key: JSON.stringify([run.project, run.feature, run.runId]),
    cells: { feature: run.feature, state: run.running ? 'running' : 'closed', tickets: run.tickets, attempts: run.attempts, fixRounds: run.fixRounds },
  }));

export default function Panel() {
  const list = read(runs);
  const error = read(failure);
  return (
    <Stack gap="md">
      {error ? <Text tone="danger">{error}</Text> : null}
      {read(unreadable).map((failed) => (
        <Text key={failed.project} tone="danger">
          {`Cannot read ${failed.project}: ${failed.error}`}
        </Text>
      ))}
      <Table
        label="Runs"
        loading={list === null && !error}
        emptyText="No Run recorded yet"
        columns={[
          { key: 'feature', label: 'Feature' },
          { key: 'state', label: 'State' },
          { key: 'tickets', label: 'Tickets', align: 'end' },
          { key: 'attempts', label: 'Attempts', align: 'end' },
          { key: 'fixRounds', label: 'Fix rounds', align: 'end', hideBelow: 'sm' },
        ]}
        rows={rows(list ?? [])}
      />
    </Stack>
  );
}
