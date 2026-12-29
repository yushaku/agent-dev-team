/** JSON values remain unknown until their consumer checks the fields it needs. */
export function parse(text: string): unknown {
  return JSON.parse(text);
}

export function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function objects(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(object);
}

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export type Reader<T> = (value: unknown) => T | undefined;
export const string: Reader<string> = (value) => (typeof value === 'string' ? value : undefined);
export const number: Reader<number> = (value) => (typeof value === 'number' ? value : undefined);
export const boolean: Reader<boolean> = (value) => (typeof value === 'boolean' ? value : undefined);
export const unknown: Reader<unknown> = (value) => value;
export function array<T>(read: Reader<T>): Reader<T[]> {
  return (value) => {
    if (!Array.isArray(value)) {
      return;
    }
    return value.flatMap((item: unknown) => {
      const result = read(item);
      return result === undefined ? [] : [result];
    });
  };
}

type Shape = Record<string, Reader<unknown>>;
type Fields<S extends Shape> = { [K in keyof S]?: ReturnType<S[K]> };
export function fields<S extends Shape>(shape: S): Reader<Fields<S>> {
  return (value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return;
    }
    const source = object(value);
    const result: Record<string, unknown> = { ...source };
    for (const [key, read] of Object.entries(shape)) {
      if (key in source) {
        const decoded = read(source[key]);
        if (source[key] !== null && source[key] !== undefined && decoded === undefined) {
          return;
        }
        result[key] = decoded;
      }
    }
    // Every declared field has passed its reader; undeclared JSON fields are preserved for whole-file merges.
    return result as Fields<S>;
  };
}

export function dictionary<T>(read: Reader<T>): Reader<Record<string, T>> {
  return (value) => {
    const entries = Object.entries(object(value));
    const result: Record<string, T> = {};
    for (const [key, item] of entries) {
      const decoded = read(item);
      if (decoded === undefined) {
        return;
      }
      result[key] = decoded;
    }
    return result;
  };
}

export function requiredFields<S extends Shape>(shape: S): Reader<{ [K in keyof S]: Exclude<ReturnType<S[K]>, undefined> }> {
  const read = fields(shape);
  return (value) => {
    const result = read(value);
    if (!result || Object.keys(shape).some((key) => result[key] === undefined)) {
      return;
    }
    return result as { [K in keyof S]: Exclude<ReturnType<S[K]>, undefined> };
  };
}
export function nullable<T>(read: Reader<T>): Reader<T | null> {
  return (value) => (value === null ? null : read(value));
}
export function pair<T, U>(first: Reader<T>, second: Reader<U>): Reader<[T, U]> {
  return (value) => {
    if (!Array.isArray(value) || value.length !== 2) {
      return;
    }
    const a = first(value[0]),
      b = second(value[1]);
    return a === undefined || b === undefined ? undefined : [a, b];
  };
}

export function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('Required value is missing');
  }
  return value;
}
