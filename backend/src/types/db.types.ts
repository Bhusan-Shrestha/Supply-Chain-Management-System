// Shared type interfaces for database model return types
// These types match the PostgreSQL schema and are used by model methods

export type DbUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  /**
   * Only `authModel.findByEmail` loads this, because only the login flow checks a
   * password. Every other query leaves it out on purpose; treat it as absent unless
   * you fetched it for a reason.
   */
  passwordHash?: string;
  kind: string;
  organizationId: string | null;
  organizationName: string | null;
  organizationType: string | null;
  active: boolean;
  verified: boolean;
  locked: boolean;
  lockedUntil: Date | null;
  failedAttempts: number;
  verificationTokenHash: string | null;
  resetTokenHash: string | null;
  resetTokenExpiresAt: Date | null;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type DbSession = {
  id: string;
  userId: string;
  refreshTokenHash: string;
  expiresAt: Date;
  rememberMe: boolean;
  revoked: boolean;
  createdAt: Date;
};