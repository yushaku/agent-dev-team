/** Yields each item after it settles, preserving order for work that must run sequentially. */
export async function* sequence<T>(items: Iterable<T>) {
  for (const item of items) {
    yield Promise.resolve(item);
  }
}

/** Attempt numbers for sequential async work; the caller decides when to stop. */
export async function* attempts() {
  for (let attempt = 0; ; attempt++) {
    yield Promise.resolve(attempt);
  }
}
