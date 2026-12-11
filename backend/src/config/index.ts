import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  // Number of reverse proxies in front of the app. Needed for the real client IP (rate limits).
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SEED_DEMO_USERS: z.enum(['true', 'false']).default('false'),
  DEMO_USER_PASSWORD: z.preprocess(
    (value) => value === '' ? undefined : value,
    z.string().min(10).max(128).optional(),
  ),
  DATABASE_URL: z.string().url().optional(),
  PGUSER: z.string().default('postgres'),
  PGPASSWORD: z.string().default('postgres'),
  PGDATABASE: z.string().default('scms'),
  PGHOST: z.string().default('localhost'),
  PGPORT: z.coerce.number().int().default(5432),
  MONGODB_URL: z.string().url().default('mongodb://localhost:27017/scms'),
  JWT_SECRET: z.string().min(32).optional(),
  JWT_ISSUER: z.string().default('scms-auth'),
  JWT_AUDIENCE: z.string().default('scms'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  MAIL_HOST: z.string().optional(),
  MAIL_PORT: z.coerce.number().optional(),
  FROM_EMAIL: z.string().email().optional(),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  MINIO_ENDPOINT: z.string().default('localhost'),
  MINIO_PORT: z.coerce.number().int().default(9000),
  MINIO_ROOT_USER: z.string().default('minioadmin'),
  MINIO_ROOT_PASSWORD: z.string().default('minioadmin123'),
  MINIO_BUCKET: z.string().default('scms-files'),
  // Boolean("false") is true, so z.coerce.boolean() would turn "false" into true.
  // Parse the two allowed strings explicitly instead.
  MINIO_USE_SSL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const config = envSchema.parse(process.env);

const knownWeakSecrets = [
  'change_this_jwt_secret_in_production',
  'local-development-secret-change-me',
];

if (config.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET must be explicitly configured with a unique secret of at least 32 characters in production');
  }
  if (config.JWT_SECRET && knownWeakSecrets.includes(config.JWT_SECRET)) {
    throw new Error('JWT_SECRET must not be a known weak or default value in production');
  }
}

if (config.NODE_ENV === 'production') {
  // Never fall back to the public development passwords in production.
  for (const key of ['PGPASSWORD', 'MINIO_ROOT_PASSWORD'] as const) {
    if (!process.env[key] && !(key === 'PGPASSWORD' && process.env.DATABASE_URL)) {
      throw new Error(`${key} must be set explicitly in production`);
    }
  }
  if (config.MINIO_ROOT_PASSWORD === 'minioadmin123' || config.PGPASSWORD === 'postgres') {
    throw new Error('Default database or storage passwords are not allowed in production');
  }
}

if (config.SEED_DEMO_USERS === 'true' && config.NODE_ENV !== 'development' && config.NODE_ENV !== 'test') {
  throw new Error('SEED_DEMO_USERS can only be enabled in development or test');
}

if (config.SEED_DEMO_USERS === 'true' &&
  (!config.DEMO_USER_PASSWORD || config.DEMO_USER_PASSWORD === 'replace_this_with_a_unique_password')) {
  throw new Error('DEMO_USER_PASSWORD must be explicitly set to a non-placeholder value when seeding demo users');
}
