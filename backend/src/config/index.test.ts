import { afterEach, describe, expect, it, vi } from 'vitest';

const originalNodeEnv = process.env.NODE_ENV;
const originalJwtSecret = process.env.JWT_SECRET;

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  vi.resetModules();
});

describe('production JWT configuration', () => {
  it('rejects the built-in JWT secret in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'change_this_jwt_secret_in_production';
    vi.resetModules();

    await expect(import('./index.js')).rejects.toThrow('JWT_SECRET must be explicitly configured');
  });

  it('accepts a configured secret of at least 32 characters', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a-test-secret-that-is-long-enough-123456';
    vi.resetModules();

    const { config } = await import('./index.js');
    expect(config.JWT_SECRET).toBe(process.env.JWT_SECRET);
  });
});
