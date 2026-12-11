import type { DbUser } from '../types/db.types.js';

/**
 * Shapes a user row may leave the server in.
 *
 * A `users` row also carries `password_hash`, `verification_token_hash` and
 * `reset_token_hash`. Those must never reach a browser, so controllers call these
 * helpers instead of `res.json(user)`. Adding a column to the table no longer
 * silently exposes it.
 */

/** What login and refresh return, so the client has one session shape everywhere. */
export function toSessionProfile(user: DbUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    kind: user.kind,
    organization: user.organizationId
      ? {
          id: user.organizationId,
          name: user.organizationName ?? '',
          type: user.organizationType ?? '',
        }
      : null,
    permissions: user.permissions,
  };
}

/** What an administrator sees on the user detail screen. */
export function toUserDetail(user: DbUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    kind: user.kind,
    organizationId: user.organizationId,
    organizationName: user.organizationName ?? null,
    organizationType: user.organizationType ?? null,
    permissions: user.permissions,
    verified: user.verified,
    active: user.active,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
