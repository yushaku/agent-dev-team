/** JSON values remain unknown until their consumer checks the fields it needs. */
export function parse(text: string): unknown {
  return JSON.parse(text);
}

export function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export type Reader<T> = (value: unknown) => T | undefined;
export const string: Reader<string> = (value) => (typeof value === 'string' ? value : undefined);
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
