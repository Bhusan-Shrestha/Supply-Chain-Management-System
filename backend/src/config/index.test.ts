import { afterEach, describe, expect, it, vi } from 'vitest';

const originalNodeEnv = process.env.NODE_ENV;
const originalJwtSecret = process.env.JWT_SECRET;
const originalSeedDemoUsers = process.env.SEED_DEMO_USERS;
const originalDemoUserPassword = process.env.DEMO_USER_PASSWORD;
const originalPg = process.env.PGPASSWORD;
const originalMinio = process.env.MINIO_ROOT_PASSWORD;

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalSeedDemoUsers === undefined) delete process.env.SEED_DEMO_USERS;
  else process.env.SEED_DEMO_USERS = originalSeedDemoUsers;
  if (originalDemoUserPassword === undefined) delete process.env.DEMO_USER_PASSWORD;
  else process.env.DEMO_USER_PASSWORD = originalDemoUserPassword;
  if (originalPg === undefined) delete process.env.PGPASSWORD; else process.env.PGPASSWORD = originalPg;
  if (originalMinio === undefined) delete process.env.MINIO_ROOT_PASSWORD; else process.env.MINIO_ROOT_PASSWORD = originalMinio;
  vi.resetModules();
});

describe('production JWT configuration', () => {
  it('rejects a weak/default JWT secret in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'change_this_jwt_secret_in_production';
    delete process.env.SEED_DEMO_USERS;
    vi.resetModules();

    await expect(import('./index.js')).rejects.toThrow('known weak');
  });

  it('rejects a missing JWT secret in production', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    delete process.env.SEED_DEMO_USERS;
    vi.resetModules();

    await expect(import('./index.js')).rejects.toThrow('JWT_SECRET must be explicitly configured');
  });

  it('accepts a configured secret of at least 32 characters', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a-test-secret-that-is-long-enough-123456';
    process.env.PGPASSWORD = 'a-unique-database-password';
    process.env.MINIO_ROOT_PASSWORD = 'a-unique-storage-password';
    vi.resetModules();

    const { config } = await import('./index.js');
    expect(config.JWT_SECRET).toBe(process.env.JWT_SECRET);
  });

  it('refuses the public default database password in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a-test-secret-that-is-long-enough-123456';
    process.env.PGPASSWORD = 'postgres';
    process.env.MINIO_ROOT_PASSWORD = 'a-unique-storage-password';
    vi.resetModules();

    await expect(import('./index.js')).rejects.toThrow('PGPASSWORD must be set');
  });

  it('starts with only DATABASE_URL for the database, as hosted Postgres gives it', async () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a-test-secret-that-is-long-enough-123456';
    process.env.DATABASE_URL = 'postgresql://app:secret@db.example.com/scms?sslmode=require';
    process.env.MINIO_ROOT_PASSWORD = 'a-unique-storage-password';
    delete process.env.PGPASSWORD;
    delete process.env.SEED_DEMO_USERS;
    vi.resetModules();

    await expect(import('./index.js')).resolves.toBeDefined();
    delete process.env.DATABASE_URL;
  });

  it('requires an explicit password before enabling demo-user seeding', async () => {
    process.env.NODE_ENV = 'development';
    process.env.SEED_DEMO_USERS = 'true';
    process.env.JWT_SECRET = 'a-test-secret-that-is-long-enough-123456';
    delete process.env.DEMO_USER_PASSWORD;
    vi.resetModules();

    await expect(import('./index.js')).rejects.toThrow('DEMO_USER_PASSWORD must be explicitly set');
  });
});
