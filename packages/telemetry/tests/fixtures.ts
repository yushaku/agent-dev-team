import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Span } from '../src/index.ts';

export const freshDb = (): string => join(mkdtempSync(join(tmpdir(), 'telemetry-')), 'home', 'telemetry.db');

export const span = (over: Partial<Span> = {}): Span => ({
  traceId: 't1',
  spanId: 's1',
  name: 'team dispatch',
  kind: 'internal',
  startNs: 1_800_000_000_000_000_001n,
  endNs: 1_800_000_000_500_000_003n,
  status: { code: 'ok' },
  attributes: {},
  links: [],
  events: [],
  ...over,
});

export const resource = { 'service.name': 'team-cli' };
