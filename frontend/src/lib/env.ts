// NEXT_PUBLIC_* values are inlined at build time, so each one must be read as a literal
// property of process.env (no destructuring, no dynamic keys).
export const env = {
  mockAuth: process.env.NEXT_PUBLIC_MOCK_AUTH === 'true',
  /** Lets a production build keep mock sign-in, for the local demo stack only. */
  mockAuthAllowedInProduction: process.env.NEXT_PUBLIC_MOCK_AUTH_ALLOW_PRODUCTION === 'true',
  showDesignSystem:
    process.env.NEXT_PUBLIC_SHOW_DESIGN_SYSTEM === 'true' || process.env.NODE_ENV !== 'production',
} as const;

if (process.env.NODE_ENV === 'production' && env.mockAuth && !env.mockAuthAllowedInProduction) {
  throw new Error(
    'NEXT_PUBLIC_MOCK_AUTH must not be enabled in a production build. ' +
      'The local demo stack sets NEXT_PUBLIC_MOCK_AUTH_ALLOW_PRODUCTION=true on purpose.',
  );
}
