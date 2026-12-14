import type { z } from 'zod';

/** Zod v4 compatible resolver for react-hook-form. Zod v4 uses `.issues` not `.errors`. */
export function zodResolver<T extends z.ZodTypeAny>(schema: T) {
  return async (data: unknown): Promise<any> => {
    const result = await schema.safeParseAsync(data);
    if (result.success) {
      return { values: result.data, errors: {} };
    }
    // react-hook-form reads errors by their full path: errors.admin.email, errors.lines[0].quantity.
    const errors: Record<string, any> = {};
    for (const issue of result.error.issues) {
      let node = errors;
      issue.path.forEach((part, i) => {
        const key = String(part);
        if (i === issue.path.length - 1) node[key] ??= { type: 'validation', message: issue.message };
        else node = node[key] ??= typeof issue.path[i + 1] === 'number' ? [] : {};
      });
    }
    return { errors, values: {} };
  };
}
