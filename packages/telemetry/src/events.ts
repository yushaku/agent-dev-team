// The `team` CLI's events as log records (../README.md): this file is the only place that knows the attribute names.
import { existsSync } from 'node:fs';
import type { Attributes } from './model.ts';
import { readLogs, type ReadFilter } from './read.ts';
import { attributeSql, EVENT_SEQ, FILTER_ATTRIBUTES, openDatabase } from './schema.ts';
import { appendEventLogs, type WriteResult } from './write.ts';

/** One row of a project's event store; (project, seq) names it. */
export interface StoredEvent {
  seq: number;
  feature: string;
  runId: string;
  type: string;
  v: number;
  actor: string;
  data: Readonly<Record<string, unknown>>;
  /** ISO 8601. */
  at: string;
  /** The trace of the command that recorded it. */
  traceId?: string;
}

/** The project's roles that review, as its config stood at the export; not part of the event. */
const REVIEW_ROLES = 'team.review_roles';

/** The highest seq exported for the project, 0 when none. Throws on a database it cannot read. */
export function exportedSeq(path: string, project: string): number {
  if (!existsSync(path)) {
    return 0;
  }
  const db = openDatabase(path);
  try {
    const sql = `SELECT max(${attributeSql(EVENT_SEQ)}) AS seq FROM logs WHERE ${attributeSql(FILTER_ATTRIBUTES.project)} = ? AND ${attributeSql(EVENT_SEQ)} IS NOT NULL`;
    return Number(db.prepare(sql).get(project)?.['seq'] ?? 0);
  } finally {
    db.close();
  }
}

/** Appends the events; a seq the project already has is skipped. Fail-open, as `appendTelemetry`. */
export function exportEvents(
  path: string,
  resource: Attributes,
  project: string,
  events: readonly StoredEvent[],
  reviewRoles?: readonly string[],
): WriteResult {
  const records = events.map(({ seq, feature, runId, type, v, actor, data, at, traceId }) => ({
    ...(traceId !== undefined && { traceId }),
    timeNs: BigInt(Date.parse(at)) * 1_000_000n,
    severity: 'info' as const,
    body: type,
    attributes: {
      'team.project': project,
      'team.feature': feature,
      'team.run_id': runId,
      [EVENT_SEQ]: seq,
      'team.event.type': type,
      'team.event.v': v,
      'team.event.actor': actor,
      'team.event.at': at,
      'team.event.data': JSON.stringify(data),
      ...(reviewRoles && { [REVIEW_ROLES]: [...reviewRoles] }),
    },
  }));
  return appendEventLogs(path, { ...resource, 'team.project': project }, records);
}

/** The projects with exported events. */
export function eventProjects(path: string): string[] {
  if (!existsSync(path)) {
    return [];
  }
  const db = openDatabase(path);
  try {
    const sql = `SELECT DISTINCT ${attributeSql(FILTER_ATTRIBUTES.project)} AS project FROM logs WHERE ${attributeSql(EVENT_SEQ)} IS NOT NULL`;
    return db
      .prepare(sql)
      .all()
      .map((row) => String(row['project']));
  } finally {
    db.close();
  }
}

/** The exported events, by project and seq: a feature's are in the order they were recorded. */
export function readEvents(
  path: string,
  filter: Pick<ReadFilter, 'project' | 'feature' | 'runId'> = {},
): (StoredEvent & { project: string; reviewRoles?: string[] })[] {
  return readLogs(path, filter)
    .filter(({ attributes }) => EVENT_SEQ in attributes)
    .map(({ attributes, traceId }) => ({
      ...(traceId !== undefined && { traceId }),
      project: String(attributes['team.project']),
      seq: Number(attributes[EVENT_SEQ]),
      feature: String(attributes['team.feature']),
      runId: String(attributes['team.run_id']),
      type: String(attributes['team.event.type']),
      v: Number(attributes['team.event.v']),
      actor: String(attributes['team.event.actor']),
      data: JSON.parse(String(attributes['team.event.data'])) as Record<string, unknown>,
      at: String(attributes['team.event.at']),
      ...(REVIEW_ROLES in attributes && { reviewRoles: attributes[REVIEW_ROLES] as string[] }),
    }))
    .sort((a, b) => a.project.localeCompare(b.project) || a.seq - b.seq);
}
