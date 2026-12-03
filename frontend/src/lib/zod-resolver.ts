import type { z } from 'zod';

/** Zod v4 compatible resolver for react-hook-form. Zod v4 uses `.issues` not `.errors`. */
export function zodResolver<T extends z.ZodTypeAny>(schema: T) {
  return async (data: unknown): Promise<any> => {
    const result = await schema.safeParseAsync(data);
    if (result.success) {
      return { values: result.data, errors: {} };
    }
    const errors: Record<string, { type: string; message: string }> = {};
    for (const issue of result.error.issues) {
      const path = issue.path[0];
      if (typeof path === 'string' && !errors[path]) {
        errors[path] = { type: 'validation', message: issue.message };
      }
    }
    return { errors, values: {} };
  };
}
