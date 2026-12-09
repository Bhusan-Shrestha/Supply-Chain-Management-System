# SCMS Implementation Updates

This document tracks known gaps between the current codebase and the target architecture described in `SCMS_TECHNOLOGY_ARCHITECTURE.md`, plus changes made during development.

## Password Hashing

- **Current:** `argon2` is installed and used in `backend/src/utils/crypto.js` via `hashPassword` / `comparePassword`.
- **Architecture target:** Argon2id. The `argon2` package implements Argon2id by default.
- **Status:** Implemented. No further action needed.

## Two-Factor Authentication (2FA)

- **Status:** Removed. 2FA/TOTP was removed from the codebase because this is a development-focused deployment and 2FA adds operational complexity without a current production requirement.
- **Removed:** `backend/src/utils/totp.ts`, 2FA columns from `users` table, `auth_login_challenges` table, `twoFactorLoginChallengeResponseSchema` from `@scms/schemas`, 2FA endpoints and tests.

## Rate Limiting

- **Status:** Implemented. Rate limiting is active to protect the server from abuse.
- **Backends:** `apiRateLimiter` (100 req/15min per IP on all `/api/v1` routes), `authRateLimiter` (10 req/15min on auth endpoints), `registerRateLimiter` (5 req/15min on registration), `exportRateLimiter` (20 req/15min on exports).
- **Files:** `backend/src/middleware/rateLimit.ts`, applied in `backend/src/app.ts` and `backend/src/routes/auth.ts`.

## IP Restriction

- **Status:** Removed. The `ip_restrictions` table and `ipRestriction` middleware were removed. Access control is handled by authentication, permissions, and organization scoping.
- **Removed:** `backend/src/middleware/ipRestriction.ts`, `ip_restrictions` table from `001_init.sql`.

## RabbitMQ

- **Status:** Not used. Background jobs run via the outbox pattern with a worker process from the same codebase. No message broker is required.
- **Removed:** All RabbitMQ references from documentation.

## Redis

- **Status:** Not used. The `redis` dependency was removed from `backend/package.json`. No Redis service is deployed in `docker-compose.yml`.
- **Removed:** `redis` npm package.

## Module Structure

- **Current:** Flat structure under `backend/src/routes/`, `backend/src/controllers/`, `backend/src/models/`.
- **Architecture target:** Domain modules under `backend/src/app/modules/` (per ADR-002).
- **Status:** Two modules exist (`health`, `inventory`) as examples. The flat structure remains for other domains. Migration to modules can proceed as features are added.

## Trade Rules

See `docs/scms-trade-rules.md` for the complete trade rule specification and the current implementation status.
