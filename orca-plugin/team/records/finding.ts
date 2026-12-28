// Findings: one JSON file each in <feature>/findings/. IDs count up per axis and are never reused (nothing deletes one).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { object, parse } from '../../ledger/json.ts';
import { Refusal } from '../config/refusal.ts';

export const axes = { standards: 'S', spec: 'P' } as const;
export const severities = ['must', 'should'];
export const statuses = ['open', 'answered', 'resolved'] as const;

export type Finding = {
  id: string;
  task: string;
  axis: keyof typeof axes;
  severity: string;
  location: string;
  text: string;
  status: (typeof statuses)[number];
  answer: { commit: string } | { rejected: string } | null;
  evidence: string | null;
};

const idShape = /^[SP][1-9]\d*$/;
const folder = (dir: string) => join(dir, 'findings');
const fileOf = (dir: string, id: string) => join(folder(dir), `${id}.json`);

function read(dir: string, id: string): Finding {
  const record = object(parse(readFileSync(fileOf(dir, id), 'utf8')));
  const strings = ['task', 'severity', 'location', 'text'].every((k) => typeof record[k] === 'string');
  if (record.id !== id || !strings || !statuses.some((s) => s === record.status) || !Object.hasOwn(axes, String(record.axis))) {
    throw new Refusal(`${fileOf(dir, id)} is not a finding record; fix the file, nothing was changed`);
  }
  return record as Finding;
}

/** Every finding of the feature, by ID. */
export function readFindings(dir: string) {
  const files = existsSync(folder(dir)) ? readdirSync(folder(dir)) : [];
  const ids = files.flatMap((f) => (f.endsWith('.json') && idShape.test(f.slice(0, -5)) ? [f.slice(0, -5)] : []));
  return ids.toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((id) => read(dir, id));
}

export function findingOf(dir: string, id: string) {
  if (!idShape.test(id) || !existsSync(fileOf(dir, id))) {
    throw new Refusal(`no finding ${id} (team finding list)`);
  }
  return read(dir, id);
}

export function nextId(dir: string, axis: Finding['axis']) {
  const prefix = axes[axis];
  const used = readFindings(dir).flatMap((f) => (f.id.startsWith(prefix) ? [Number(f.id.slice(1))] : []));
  return `${prefix}${String(Math.max(0, ...used) + 1)}`;
}

/** Atomic; call it under the feature's lock. */
export function writeFinding(dir: string, finding: Finding) {
  mkdirSync(folder(dir), { recursive: true });
  const file = fileOf(dir, finding.id);
  const tmp = `${file}.tmp.${String(process.pid)}`;
  writeFileSync(tmp, JSON.stringify(finding, null, 2) + '\n');
  renameSync(tmp, file);
}
