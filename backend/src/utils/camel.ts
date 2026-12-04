/** Converts `snake_case` keys to `camelCase` so PostgreSQL rows match the
 *  frontend/shared Zod contracts, which use camelCase throughout. */
export function camelize(str: string): string {
  return str.replace(/[_ -](.)/g, (_match: string, char: string): string => char.toUpperCase());
}

export function camelizeKeys<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    result[camelize(key)] = value;
  }
  return result as T;
}

export function camelizeRows(rows: unknown[]): unknown[] {
  return rows.map((row) =>
    row !== null && typeof row === 'object' && !Array.isArray(row)
      ? camelizeKeys(row as Record<string, unknown>)
      : row,
  );
}
