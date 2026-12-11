import { z } from 'zod';
import { addressSchema } from './address';
import { ORG_TYPES, ROLE_KINDS, isPermission } from './permissions';
import {
  emailSchema,
  isoDateTimeSchema,
  mobileSchema,
  orgNameSchema,
  panVatSchema,
  passwordContainsPersonalData,
  passwordSchema,
  personNameSchema,
} from './primitives';

/**
 * Contracts between the web app and auth-service / identity-service. The backend validates
 * requests with these schemas and the web forms use the very same ones, so a rule can never
 * differ between the two.
 */

export const sessionUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  kind: z.enum(ROLE_KINDS),
  organization: z.object({ id: z.uuid(), name: z.string(), type: z.enum(ORG_TYPES) }).nullable(),
  /** For showing and hiding screens only. Every service checks permissions again on its own. */
  permissions: z.array(z.string()).transform((keys) => keys.filter(isPermission)),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password').max(128),
  rememberMe: z.boolean().default(false),
});

/** Returned by login, refresh and "who am I". The refresh token travels in an httpOnly cookie. */
export const sessionResponseSchema = z.object({
  accessToken: z.string().min(20),
  expiresAt: isoDateTimeSchema,
  user: sessionUserSchema,
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const loginResponseSchema = sessionResponseSchema;

/** Fields shared by customer sign-up and the first administrator of an organization. */
export const accountFields = z.strictObject({
  name: personNameSchema,
  email: emailSchema,
  mobile: mobileSchema,
  password: passwordSchema,
});

export const organizationDetailsFields = z.strictObject({
  name: orgNameSchema,
  type: z.enum(ORG_TYPES),
  panVat: panVatSchema,
  mobile: mobileSchema,
  address: addressSchema,
});

export const registrationResponseSchema = z.object({
  /** The account exists; it can sign in once its email is verified. */
  status: z.enum(['pending', 'approved']),
  emailVerificationRequired: z.boolean(),
  /** True when the account was created but the verification email could not be sent. */
  emailDeliveryFailed: z.boolean().optional(),
});
