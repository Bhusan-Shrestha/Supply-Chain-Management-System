import 'dotenv/config';
import { z } from 'zod';

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => value === '' ? undefined : value, schema.optional());

const envSchema = z.object({
  // Unset = login rate limits are counted in memory.
  REDIS_URL: optional(z.string().url()),
  // Unset = no Google button.
  GOOGLE_CLIENT_ID: optional(z.string()),
  // Set by Render: the commit being served.
  RENDER_GIT_COMMIT: optional(z.string()),
  // Khalti sandbox (https://dev.khalti.com). Unset = online payments answer "not configured".
  KHALTI_SECRET_KEY: optional(z.string()),
  KHALTI_HOST: z.string().url().default('https://dev.khalti.com'),
  // eSewa sandbox: the public test merchant. Override all four for live payments.
  ESEWA_PRODUCT_CODE: z.string().default('EPAYTEST'),
  ESEWA_SECRET_KEY: z.string().default('8gBm/:&EnhH.1/q'),
  ESEWA_FORM_URL: z.string().url().default('https://rc-epay.esewa.com.np/api/epay/main/v2/form'),
  ESEWA_STATUS_URL: z.string().url().default('https://rc.esewa.com.np'),
  // NVIDIA NIM (OpenAI-compatible). Unset = the assistant answers "not configured".
  // Google Gemini (its OpenAI-compatible endpoint). When this key is set it is used instead of NVIDIA.
  GEMINI_API_KEY: optional(z.string()),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  NVIDIA_API_KEY: optional(z.string()),
  NVIDIA_MODEL: z.string().default('nvidia/nemotron-3.5-lightning-30b-a3b'),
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
  // Both set = authenticated SMTP with STARTTLS (e.g. Resend on port 2587). Unset for Mailpit.
  MAIL_USER: z.string().optional(),
  MAIL_PASSWORD: z.string().optional(),
  FROM_EMAIL: z.string().email().optional(),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  OBJECT_STORAGE_ENDPOINT: z.string().default('localhost'),
  OBJECT_STORAGE_PORT: z.coerce.number().int().default(9000),
  OBJECT_STORAGE_ACCESS_KEY: z.string().default('minioadmin'),
  OBJECT_STORAGE_SECRET_KEY: z.string().default('minioadmin123'),
  OBJECT_STORAGE_BUCKET: z.string().default('scms-files'),
  OBJECT_STORAGE_REGION: z.string().default('us-east-1'),
  // Boolean("false") is true, so z.coerce.boolean() would turn "false" into true.
  // Parse the two allowed strings explicitly instead.
  OBJECT_STORAGE_USE_SSL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

// shortcut: servers still configured with the old MINIO_* names keep working; delete once Render uses OBJECT_STORAGE_*.
for (const [old, name] of Object.entries({
  MINIO_ENDPOINT: 'ENDPOINT', MINIO_PORT: 'PORT', MINIO_ROOT_USER: 'ACCESS_KEY', MINIO_ROOT_PASSWORD: 'SECRET_KEY',
  MINIO_BUCKET: 'BUCKET', MINIO_REGION: 'REGION', MINIO_USE_SSL: 'USE_SSL',
})) {
  if (process.env[old] !== undefined) process.env[`OBJECT_STORAGE_${name}`] ??= process.env[old];
}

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
  // With DATABASE_URL (hosted Postgres) the PG* settings are not used.
  if (!config.DATABASE_URL && (!process.env.PGPASSWORD || config.PGPASSWORD === 'postgres')) {
    throw new Error('PGPASSWORD must be set to a non-default value in production');
  }
  if (!process.env.OBJECT_STORAGE_SECRET_KEY || config.OBJECT_STORAGE_SECRET_KEY === 'minioadmin123') {
    throw new Error('OBJECT_STORAGE_SECRET_KEY must be set to a non-default value in production');
  }
}

if (config.SEED_DEMO_USERS === 'true' && config.NODE_ENV !== 'development' && config.NODE_ENV !== 'test') {
  throw new Error('SEED_DEMO_USERS can only be enabled in development or test');
}

if (config.SEED_DEMO_USERS === 'true' &&
  (!config.DEMO_USER_PASSWORD || config.DEMO_USER_PASSWORD === 'replace_this_with_a_unique_password')) {
  throw new Error('DEMO_USER_PASSWORD must be explicitly set to a non-placeholder value when seeding demo users');
}
