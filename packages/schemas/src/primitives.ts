import { z } from 'zod';
import { RX } from './regex';
import { cleanText } from './text';

export const uuidSchema = z.uuid();

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Accepts 98XXXXXXXX or +977 98XXXXXXXX and returns the 10 digit national number. */
export function normalizeMobile(input: string): string {
  return input.replace(/^\+977[- ]?/, '');
}
export const mobileSchema = z
  .string()
  .trim()
  .regex(RX.mobile, 'Enter a valid Nepal mobile number')
  .transform(normalizeMobile);

export const panVatSchema = z
  .string()
  .trim()
  .regex(RX.panVat, 'PAN or VAT number must be 9 digits');

export const personNameSchema = cleanText(100, 2).refine(
  (v) => RX.personName.test(v),
  'Enter a valid name',
);
export const orgNameSchema = cleanText(120, 2).refine(
  (v) => RX.orgName.test(v),
  'Enter a valid organization name',
);

export const skuSchema = z.string().trim().toUpperCase().regex(RX.sku, 'Invalid SKU');
export const batchNoSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(RX.batchNo, 'Invalid batch number');
export const locationCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(RX.locationCode, 'Invalid location code');
export const unitCodeSchema = z.string().trim().regex(RX.unitCode, 'Invalid unit code');
export const idempotencyKeySchema = z.string().regex(RX.idempotencyKey);

/** Money travels as a decimal string and is parsed with a decimal library, never as a float. */
export const moneySchema = z
  .string()
  .trim()
  .regex(RX.money, 'Enter an amount with up to 2 decimals')
  .refine((v) => Number(v) > 0, 'Amount must be above zero');

export const quantitySchema = z.number().int().min(1).max(1_000_000);

/** 0 to 100 with at most 2 decimals. */
export const percentSchema = z
  .number()
  .min(0)
  .max(100)
  .refine((v) => Math.round(v * 100) / 100 === v, 'At most 2 decimals');

export const ratingSchema = z.number().int().min(1).max(5);

export const isoDateTimeSchema = z.iso.datetime();

// A short list of passwords that satisfy the pattern but are guessed first. Extend per deployment.
const COMMON_PASSWORDS = new Set([
  'password123!',
  'password@123',
  'password1234',
  'qwerty12345!',
  'welcome@123',
  'admin@12345',
  'letmein@123',
  'changeme123!',
  'p@ssw0rd123',
  'iloveyou@123',
]);

export const passwordSchema = z
  .string()
  .max(128)
  .regex(
    RX.password,
    'Use 10 to 128 characters with a lower case letter, an upper case letter, a digit and a symbol',
  )
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), 'This password is too common');

/** Context rule the pattern cannot express: no part of the email or name in the password. */
export function passwordContainsPersonalData(
  password: string,
  ctx: { email?: string; name?: string },
): boolean {
  const lower = password.toLowerCase();
  const local = ctx.email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return true;
  const first = ctx.name?.trim().split(/\s+/)[0]?.toLowerCase();
  return Boolean(first && first.length >= 4 && lower.includes(first));
}
