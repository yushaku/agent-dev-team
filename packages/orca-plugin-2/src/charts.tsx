// The charts, drawn with Orca's boxes: a bar is a Box with a percentage width. Kind is written on each bar or
// beside it, so no chart depends on colour alone.
import { Box, Heading, Row, Stack, Text, type Tone } from 'orca';
import { count, duration, notCounted, spent } from './format.ts';
import type { Bar, Dispatch, RunDetail, Ticket } from './protocol.ts';

const KINDS: Record<Dispatch['kind'], { letter: string; name: string; tone: Tone }> = {
  build: { letter: 'B', name: 'build', tone: 'accent' },
  review: { letter: 'R', name: 'review', tone: 'success' },
  fix: { letter: 'F', name: 'fix', tone: 'warning' },
};

/** Below this share of the axis a bar is too narrow to hold its letters. */
const LABELLED = 7;

const percent = (n: number) => `${String(n)}%` as `${number}%`;

const idOf = (ticket: string, d: Dispatch): string => `${ticket}:${d.role}:${String(d.round)}:${String(d.attempt)}`;

const share = (value: number, max: number): number => (max > 0 ? Math.max(value > 0 ? 1 : 0, Math.round((value / max) * 100)) : 0);

interface Segment extends Bar {
  id: string;
  label: string;
  tone: Tone;
}

interface Placed extends Segment {
  left: number;
  width: number;
}

/** Puts each segment in the first row whose last one has ended, so overlapping work never hides. */
function rowsOf(segments: Segment[], from: number, span: number): Placed[][] {
  const rows: Placed[][] = [];
  for (const segment of [...segments].sort((a, b) => a.startMs - b.startMs)) {
    const left = Math.min(99, Math.round(((segment.startMs - from) / span) * 100));
    const right = Math.min(100, Math.max(left + 1, Math.round(((segment.endMs - from) / span) * 100)));
    const placed = { ...segment, left, width: right - left };
    const row = rows.find((other) => {
      const last = other.at(-1);
      return last !== undefined && last.left + last.width <= left;
    });
    if (row) {
      row.push(placed);
    } else {
      rows.push([placed]);
    }
  }
  return rows;
}

/** Each segment with the free share before it. */
function withSpaces(row: Placed[]) {
  let end = 0;
  return row.map((segment) => {
    const space = segment.left - end;
    end = segment.left + segment.width;
    return { ...segment, space };
  });
}

function Lane({ name, segments, from, span }: { name: string; segments: Segment[]; from: number; span: number }) {
  return (
    <Box direction="row" gap="sm" align="center">
      <Box width={48} shrink={false}>
        <Text size="xs" truncate>
          {name}
        </Text>
      </Box>
      <Box grow gap="xs">
        {rowsOf(segments, from, span).map((row, index) => (
          <Box key={`row:${name}:${String(index)}`} direction="row" height={18}>
            {withSpaces(row).flatMap(({ space, ...segment }) => [
              space > 0 ? <Box key={`space:${segment.id}`} width={percent(space)} /> : null,
              <Box
                key={`bar:${segment.id}`}
                width={percent(segment.width)}
                background={segment.tone}
                border={segment.tone}
                radius="sm"
                align="center"
                justify="center"
              >
                {segment.width >= LABELLED ? <Text size="xs">{segment.label}</Text> : null}
              </Box>,
            ])}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function Legend() {
  const items = [...Object.values(KINDS), { letter: 'G', name: 'gate wait', tone: 'neutral' as const }];
  return (
    <Row gap="md" wrap>
      {items.map((item) => (
        <Row key={item.letter} gap="xs" align="center">
          <Box width={10} height={10} radius="sm" background={item.tone} border={item.tone} />
          <Text size="xs" muted>
            {`${item.letter} ${item.name}`}
          </Text>
        </Row>
      ))}
    </Row>
  );
}

export function Timeline({ detail: { run, tickets, gates } }: { detail: RunDetail }) {
  const from = run.startMs;
  const span = Math.max(1, run.endMs - from);
  const waits = gates.map((gate) => ({
    ...gate,
    id: `gate:${gate.gate}:${String(gate.startMs)}`,
    label: gate.gate.replace('gate', 'G'),
    tone: 'neutral' as const,
  }));
  return (
    <Stack gap="sm">
      <Heading level={3}>Timeline</Heading>
      <Legend />
      {waits.length ? <Lane name="Gates" segments={waits} from={from} span={span} /> : null}
      {tickets.map(({ ticket, dispatches }) => (
        <Lane
          key={ticket}
          name={ticket}
          from={from}
          span={span}
          segments={dispatches.map((d) => ({ ...d, id: idOf(ticket, d), label: `${KINDS[d.kind].letter}${String(d.round)}`, tone: KINDS[d.kind].tone }))}
        />
      ))}
      <Box direction="row" justify="between">
        <Text size="xs" muted>
          Start
        </Text>
        <Text size="xs" muted>{`${run.running ? 'Now' : 'Closed'}, ${duration(span)}`}</Text>
      </Box>
    </Stack>
  );
}

/** A labelled horizontal bar, `value` out of `max`. */
function Measure({ id, value, max, tone }: { id: string; value: number; max: number; tone: Tone }) {
  return (
    <Box height={8} radius="sm" background="muted" direction="row">
      <Box key={id} width={percent(share(value, max))} background={tone} border={tone} radius="sm" />
    </Box>
  );
}

export function WorkerTime({ tickets }: { tickets: Ticket[] }) {
  const all = tickets.flatMap(({ ticket, dispatches }) => dispatches.map((d) => ({ ticket, d, ms: d.endMs - d.startMs })));
  const max = Math.max(0, ...all.map(({ ms }) => ms));
  return (
    <Stack gap="sm">
      <Heading level={3}>Worker time</Heading>
      {all.map(({ ticket, d, ms }) => {
        const id = idOf(ticket, d);
        const who = `${ticket} ${KINDS[d.kind].name} r${String(d.round)}${d.attempt > 1 ? ` attempt ${String(d.attempt)}` : ''} (${d.role})`;
        return (
          <Box key={`time-row:${id}`} gap="xs">
            <Box direction="row" justify="between" gap="sm">
              <Text size="xs" truncate>
                {[who, d.model].filter(Boolean).join(', ')}
              </Text>
              <Text size="xs" muted>{`${duration(ms)}${d.running ? ', running' : ''}`}</Text>
            </Box>
            <Text size="xs" muted>
              {spent(d.usage?.tokens ?? null, d.usage?.costUsd ?? null)}
            </Text>
            <Measure id={`time:${id}`} value={ms} max={max} tone={KINDS[d.kind].tone} />
          </Box>
        );
      })}
    </Stack>
  );
}

export function Rounds({ tickets }: { tickets: Ticket[] }) {
  const max = Math.max(0, ...tickets.map((t) => t.attempts));
  return (
    <Stack gap="sm">
      <Heading level={3}>Fix rounds and attempts</Heading>
      {tickets.map((t) => (
        <Box key={`rounds:${t.ticket}`} gap="xs">
          <Box direction="row" justify="between" gap="sm">
            <Text size="xs">{t.ticket}</Text>
            <Text size="xs" muted>{`${count(t.fixRounds, 'fix round')}, ${count(t.attempts, 'attempt')}`}</Text>
          </Box>
          <Measure id={`attempts:${t.ticket}`} value={t.attempts} max={max} tone="accent" />
        </Box>
      ))}
    </Stack>
  );
}

export function TicketUsage({ tickets }: { tickets: Ticket[] }) {
  const max = Math.max(0, ...tickets.map((t) => t.usage.tokens ?? 0));
  return (
    <Stack gap="sm">
      <Heading level={3}>Tokens and cost</Heading>
      {tickets.map(({ ticket, usage }) => (
        <Box key={`usage:${ticket}`} gap="xs">
          <Box direction="row" justify="between" gap="sm">
            <Text size="xs">{ticket}</Text>
            <Text size="xs" muted>
              {[spent(usage.tokens, usage.costUsd), notCounted(usage)].filter(Boolean).join(', ')}
            </Text>
          </Box>
          <Measure id={`tokens:${ticket}`} value={usage.tokens ?? 0} max={max} tone="accent" />
        </Box>
      ))}
    </Stack>
  );
}
