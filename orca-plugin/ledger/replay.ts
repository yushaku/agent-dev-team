// Replay: how the generations of one source file are merged before they are parsed again. Nothing here knows an Agent.

// Match repeated records by occurrence. Place old-only records before the next shared
// record, or before the new tail if the streams have no further common anchor.
export function union<T>(older: T[], newer: T[], key: (value: T) => string): T[] {
  const positions = new Map<string, number[]>();
  older.forEach((value, i) => {
    const k = key(value);
    const indexes = positions.get(k);
    if (indexes) {
      indexes.push(i);
    } else {
      positions.set(k, [i]);
    }
  });
  const counts = new Map<string, number>();
  const matches = newer.map((value) => {
    const k = key(value);
    const count = counts.get(k) || 0;
    counts.set(k, count + 1);
    return positions.get(k)?.[count];
  });
  const shared = new Set(matches);
  const result: T[] = [];
  let i = 0;
  function copyUntil(end: number) {
    while (i < end) {
      if (!shared.has(i)) {
        result.push(older[i]);
      }
      i++;
    }
  }
  const lastAnchor = matches.findLastIndex((index) => index !== undefined);
  newer.forEach((value, n) => {
    if (n > lastAnchor) {
      copyUntil(older.length);
    } else if (matches[n] !== undefined) {
      copyUntil(matches[n]);
    }
    result.push(value);
  });
  copyUntil(older.length);
  return result;
}

/** The default merge of two generations of a JSONL file: one extends the other, or their lines are unioned. */
export function mergeLines(old: string, fresh: string) {
  if (fresh.startsWith(old)) {
    return fresh;
  }
  if (old.startsWith(fresh)) {
    return old;
  }
  return union(old.replace(/\n$/, '').split('\n'), fresh.replace(/\n$/, '').split('\n'), (line) => line).join('\n') + '\n';
}
