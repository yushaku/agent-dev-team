// The report a worker filled in, rewritten on submit: generated verdict line, findings and Revision.
import type { Finding } from '../state/finding.ts';

export const skeletonMark = '<!-- team skeleton';

const flat = (text: string) => text.replaceAll(/\s+/g, ' ').trim();

function answered(f: Finding) {
  if (f.status !== 'answered' || !f.answer) {
    return '';
  }
  const how = 'commit' in f.answer ? `commit ${f.answer.commit.slice(0, 9)}` : `rejected: ${flat(f.answer.rejected)}`;
  return ` (${how}; not verified)`;
}

/** One line per finding, in the form `team-legacy` reads for the next round. */
function line(f: Finding) {
  const severity = f.severity === 'must' ? 'Must fix' : 'Should fix';
  const where = `${f.location}: ${flat(f.text)}`;
  return f.status === 'resolved' ? `- ${f.id} ${severity}: resolved. ${where} (${flat(f.evidence ?? '')})` : `- ${f.id} ${severity}. ${where}${answered(f)}`;
}

export const axisLines = (findings: Finding[], prefix: 'S' | 'P') => {
  const lines = findings.filter((f) => f.id.startsWith(prefix)).map((f) => line(f));
  return lines.length > 0 ? lines : ['No findings.'];
};

type Section = { title: string; body: string[] };

/** The header lines, then one section per `## ` heading. */
export function sections(text: string) {
  const head: string[] = [];
  const parts: Section[] = [];
  for (const row of text.replace(/\n$/, '').split('\n')) {
    if (row.startsWith('## ')) {
      parts.push({ title: row.slice(3), body: [] });
    } else {
      (parts.at(-1)?.body ?? head).push(row);
    }
  }
  return { head, parts };
}

export const bodyOf = (parts: Section[], title: string) => parts.find((s) => s.title === title)?.body ?? [];
export const written = (body: string[]) => body.filter((l) => l.trim() !== '' && !l.startsWith('OPTIONAL:'));

type Generated = { verdictLine: string; previous: string; revision: string; findings?: Record<string, string[]> };

export function rewrite(text: string, { verdictLine, previous, revision, findings = {} }: Generated) {
  const { head, parts } = sections(text);
  for (const [title, body] of Object.entries(findings)) {
    const at = parts.find((s) => s.title === title);
    if (at) {
      at.body = body;
    } else {
      parts.push({ title, body });
    }
  }
  const result = parts.find((s) => s.title === 'Result') ?? { title: 'Result', body: [] };
  if (!parts.includes(result)) {
    parts.unshift(result);
  }
  const prose = written(result.body);
  result.body = [verdictLine, ...(prose[0] === previous ? prose.slice(1) : prose)];
  const out = head
    .filter((l) => !l.startsWith(skeletonMark) && !l.startsWith('OPTIONAL:'))
    .map((l) => (l.startsWith('Revision:') ? `Revision: ${revision}` : l));
  for (const { title, body } of parts) {
    const kept = body.filter((l) => !l.startsWith('OPTIONAL:'));
    if (kept.some((l) => l.trim() !== '')) {
      out.push(`## ${title}`, ...kept);
    }
  }
  return out.join('\n') + '\n';
}
