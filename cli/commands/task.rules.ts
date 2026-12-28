export const taskMissing = { spec: '<spec> required' };

const WIDTH = 70;

/** A title from a goal: its first sentence or clause, cut at a word with `…` when that is still too long. */
export function shortTitle(goal: string) {
  const [line = ''] = goal.trim().split(/\r?\n/);
  const [clause = ''] = line.split(/[!.:;?](?:\s|$)|\s[–—-]\s/);
  if (clause.length <= WIDTH) {
    return clause;
  }
  const space = clause.lastIndexOf(' ', WIDTH);
  return `${clause.slice(0, space > 0 ? space : WIDTH).trimEnd()}…`;
}
