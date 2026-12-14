import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { zodResolver } from './zod-resolver';

describe('zodResolver', () => {
  it('puts each message on the field it belongs to, however deep', async () => {
    const schema = z.object({ admin: z.object({ name: z.string().min(1, 'Name is required') }), lines: z.array(z.object({ qty: z.number() })) });
    const { errors } = await zodResolver(schema)({ admin: { name: '' }, lines: [{ qty: 'x' }] });
    expect(errors.admin.name.message).toBe('Name is required');
    expect(errors.lines[0].qty).toBeDefined();
  });
});
