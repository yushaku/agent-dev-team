/** The OTel data model as the store holds it. Times are nanoseconds since the Unix epoch. */
export type Attributes = Record<string, string | number | boolean | string[]>;

export interface SpanEvent {
  timeNs: bigint;
  name: string;
  attributes: Attributes;
}

export interface SpanLink {
  traceId: string;
  spanId: string;
  attributes?: Attributes;
}

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: 'internal' | 'server' | 'client' | 'producer' | 'consumer';
  startNs: bigint;
  endNs: bigint;
  status: { code: 'unset' | 'ok' | 'error'; message?: string };
  attributes: Attributes;
  links: SpanLink[];
  events: SpanEvent[];
}

export interface LogRecord {
  timeNs: bigint;
  severity: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  body: string;
  attributes: Attributes;
  traceId?: string;
  spanId?: string;
}

/** One measurement: a counter's increment, a gauge's value or one histogram observation. */
export interface MetricPoint {
  name: string;
  kind: 'counter' | 'gauge' | 'histogram';
  timeNs: bigint;
  value: number;
  attributes: Attributes;
}

/** What one append writes; `resource` describes the process that made all of it. */
export interface Batch {
  resource: Attributes;
  spans?: Span[];
  logs?: LogRecord[];
  metrics?: MetricPoint[];
}
