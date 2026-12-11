import { z } from 'zod';

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).optional(),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Read `limit` and `offset` from a query string. Bad values give a 400, never a database error. */
export function parsePagination(query: unknown, defaultLimit = 50, maxLimit = 100) {
  const { limit, offset } = querySchema.parse(query);
  return { limit: Math.min(limit ?? defaultLimit, maxLimit), offset };
}
