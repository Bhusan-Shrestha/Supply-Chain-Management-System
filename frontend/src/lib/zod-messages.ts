import { z } from 'zod';

/**
 * Plain-language defaults for the messages Zod produces on its own. A schema that sets its own
 * message always wins, these only fill the gaps (a missing field, an empty select).
 */
z.config({
  customError: (issue) => {
    if (issue.code === 'invalid_type') {
      const input: unknown = issue.input;
      if (
        input === undefined ||
        input === null ||
        input === '' ||
        (typeof input === 'number' && Number.isNaN(input))
      ) {
        return 'This field is required';
      }
      return 'This value is not in the right format';
    }
    if (issue.code === 'too_small' && issue.origin === 'string') {
      return issue.input === '' || Number(issue.minimum) <= 1 ? 'This field is required' : `Enter at least ${String(issue.minimum)} characters`;
    }
    if (issue.code === 'invalid_value') return 'Choose an option';
    if (issue.code === 'invalid_format' && issue.format === 'email') {
      return 'Enter a valid email address';
    }
    return undefined;
  },
});
