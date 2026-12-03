import { z } from 'zod';
import { escapeLike, normalizeText } from './text';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

const limit = z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT);

/** Optional search text: trimmed, at most 100 characters, empty means no search. */
export const searchText = z
  .string()
  .max(400)
  .transform((s) => normalizeText(s))
  .pipe(z.string().max(100))
  .transform((s) => (s === '' ? undefined : s))
  .optional();

/**
 * Query schema for page based lists. Sort fields are an allowlist, unknown query parameters are
 * rejected, and repeated parameters (arrays) fail validation instead of being guessed at.
 */
export function listQuery<const F extends readonly [string, ...string[]]>(sortFields: F) {
  return z.strictObject({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit,
    q: searchText,
    sort: z.enum(sortFields).optional(),
    order: z.enum(['asc', 'desc']).default('asc'),
  });
}

/** Query schema for cursor based lists (orders, movements, audit, messages, notifications). */
export const cursorQuery = z.strictObject({
  cursor: z.string().max(512).optional(),
  limit,
});

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface CursorMeta {
  limit: number;
  nextCursor: string | null;
}
export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}
export interface CursorPaged<T> {
  data: T[];
  meta: CursorMeta;
}

export function pageMeta(page: number, limitValue: number, total: number): PageMeta {
  return { page, limit: limitValue, total, totalPages: Math.max(1, Math.ceil(total / limitValue)) };
}

export { escapeLike };
