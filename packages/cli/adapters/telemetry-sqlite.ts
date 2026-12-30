// The telemetry `team` writes into the machine's store (packages/telemetry), one batch per command.
// Fail-open: `appendTelemetry` returns its error, and it is dropped here.
import { randomBytes } from 'node:crypto';
import { appendTelemetry, type Attributes, exportedSeq, exportEvents, type LogRecord, type MetricPoint, type Span } from 'telemetry';
import type { Facts, Telemetry } from '../ports/telemetry.ts';

type Current = {
  readonly traceId: string;
  facts: Facts;
  readonly spans: Span[];
  readonly logs: LogRecord[];
  readonly metrics: MetricPoint[];
  readonly links: Span['links'];
  /** Effects still running: one that rejected beside them may end the command first. */
  readonly pending: Promise<unknown>[];
};

/** From the trace id, so that a link needs nothing but the trace id an event stored. */
const rootSpanId = (traceId: string): string => traceId.slice(16);

/** A `performance.now()` reading as the store's time. */
const toNs = (ms: number): bigint => BigInt(Math.round((performance.timeOrigin + ms) * 1000)) * 1000n;
const nowNs = (): bigint => toNs(performance.now());

function merged(facts: Facts, more: Facts): Facts {
  const lists = Object.entries(more).flatMap(([name, value]) => {
    const before = facts[name];
    return Array.isArray(value) && Array.isArray(before) ? [[name, [...new Set([...before, ...value])]] as [string, string[]]] : [];
  });
  return { ...facts, ...more, ...Object.fromEntries(lists) };
}

const status = (error?: string): Span['status'] => (error === undefined ? { code: 'ok' } : { code: 'error', message: error });

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function sqliteTelemetry(path: string, resource: Attributes): Telemetry {
  let current: Current | undefined;

  const span = (into: Current, name: string, startNs: bigint, error: string | undefined, over: Partial<Span>): void => {
    into.spans.push({
      traceId: into.traceId,
      spanId: randomBytes(8).toString('hex'),
      parentSpanId: rootSpanId(into.traceId),
      name,
      kind: 'client',
      startNs,
      endNs: nowNs(),
      status: status(error),
      attributes: {},
      links: [],
      events: [],
      ...over,
    });
  };

  function write(into: Current): void {
    const { facts, spans, logs, metrics } = into;
    const withFacts = <T extends { attributes: Attributes }>(one: T): T => ({ ...one, attributes: { ...facts, ...one.attributes } });
    const own = { ...resource, ...('team.project' in facts && { 'team.project': facts['team.project'] }) };
    appendTelemetry(path, { resource: own, spans: spans.map(withFacts), logs: logs.map(withFacts), metrics: metrics.map(withFacts) });
  }

  return {
    async command(name, work, since = performance.now()) {
      const into: Current = { traceId: randomBytes(16).toString('hex'), facts: {}, spans: [], logs: [], metrics: [], links: [], pending: [] };
      current = into;
      const startNs = toNs(since);
      const end = (error: string | undefined): void => {
        current = undefined;
        span(into, `team ${name}`, startNs, error, {
          spanId: rootSpanId(into.traceId),
          parentSpanId: undefined,
          kind: 'internal',
          links: into.links,
        });
        const value = Number((nowNs() - startNs) / 1000n) / 1000;
        into.metrics.push({ name: 'team.command.duration_ms', kind: 'histogram', timeNs: nowNs(), value, attributes: { 'team.command': name } });
        write(into);
      };
      try {
        const code = await work().finally(() => Promise.allSettled(into.pending));
        end(code === 0 ? undefined : (into.logs.findLast(({ severity }) => severity === 'error')?.body ?? `exit ${String(code)}`));
        return code;
      } catch (error) {
        end(messageOf(error));
        throw error;
      }
    },
    effect<T>(name: string, work: () => T): T {
      const into = current;
      if (!into) {
        return work();
      }
      const startNs = nowNs();
      const end = (error?: string): void => {
        span(into, name, startNs, error, {});
      };
      const failed = (error: unknown): never => {
        end(messageOf(error));
        throw error;
      };
      try {
        const result = work();
        if (result instanceof Promise) {
          const ended = result.then((value: unknown) => {
            end();
            return value;
          }, failed);
          into.pending.push(ended);
          return ended as T;
        }
        end();
        return result;
      } catch (error) {
        return failed(error);
      }
    },
    set(facts) {
      if (current) {
        current.facts = merged(current.facts, facts);
      }
    },
    log(severity, body, facts = {}) {
      current?.logs.push({
        timeNs: nowNs(),
        severity,
        body,
        attributes: { ...facts },
        traceId: current.traceId,
        spanId: rootSpanId(current.traceId),
      });
    },
    count(name, facts = {}) {
      current?.metrics.push({ name, kind: 'counter', timeNs: nowNs(), value: 1, attributes: { ...facts } });
    },
    link(traceId) {
      current?.links.push({ traceId, spanId: rootSpanId(traceId) });
    },
    traceId: () => current?.traceId ?? '',
    export(project, after, reviewRoles) {
      try {
        const events = after(exportedSeq(path, project));
        if (events.length > 0) {
          exportEvents(path, resource, project, events, reviewRoles());
        }
      } catch {
        // Fail-open: a later command catches up.
      }
    },
  };
}
