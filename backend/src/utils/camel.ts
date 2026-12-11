/** Converts `snake_case` keys to `camelCase` so PostgreSQL rows match the
 *  frontend/shared Zod contracts, which use camelCase throughout. */
export function camelize(str: string): string {
  return str.replace(/[_ -](.)/g, (_match: string, char: string): string => char.toUpperCase());
}

type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}`
  : S;

type Camelized<T> = {
  [K in keyof T as K extends string ? CamelCase<K> : K]: T[K];
};

export function camelizeKeys<T extends Record<string, unknown>>(obj: T): Camelized<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    result[camelize(key)] = value;
  }
  return result as Camelized<T>;
}

export function camelizeRows<T extends Record<string, unknown>>(rows: T[]): Camelized<T>[] {
  return rows.map((row) =>
    row !== null && typeof row === 'object' && !Array.isArray(row)
      ? camelizeKeys(row)
      : (row as Camelized<T>),
  );
}
