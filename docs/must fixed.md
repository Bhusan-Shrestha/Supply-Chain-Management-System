# Must-Fix Endpoint Gaps

These endpoint and frontend contract fixes are included in the repository update pushed to `origin/main`.

| Area | Fix |
|---|---|
| Authentication | Scoped inventory authentication to matched inventory routes so public login and registration routes can reach their handlers. |
| Marketplace and locations | Connected the marketplace screen to `/reference/marketplace` and the locations screen to `/warehouses`, using the actual response shapes. |
| Quotes | Replaced the nonexistent `/quotes` resource flow with the existing server-calculated `/price-quote` endpoint. Quotes are calculated, not persisted. |
| Stock transfers | Added a tenant-scoped transfer listing and persistent transfer records linking the outbound and inbound movements. |
| Trade rules | Matched frontend field names to the API and added the permission-protected `PATCH /trade-rules/:id` update. |
| Payment proofs | Added organization-scoped proof listing, corrected verification URLs to include both order and proof IDs, persisted verifier reasons, and removed the unsupported `BANK_TRANSFER` type. |
| Reference data | Aligned district/local-level IDs to UUID strings and filtered districts by province name. |
| Addresses | Updated address forms to use reference UUIDs and the backend's nested address payload. |
| Order isolation | Scoped order lists/details and locked lifecycle changes to authenticated parties; invalid state changes are rejected. |
| Inventory isolation | Scoped reads to the authenticated organization, verified ownership for stock operations, serialized FEFO allocation, reserved/releases balances atomically, and blocked OUT movements that exceed unreserved stock. |
| Shipment isolation | Scoped shipment reads, creation, payment recording, and lifecycle changes to the order parties; status transitions require the expected current state. |
| Stock movement form | Limited normal movements to IN/OUT; transfers use the dedicated transfer endpoint rather than recording a no-op movement. |

## Database migrations

- `002_payment_proof_reason.sql` stores the optional verification reason.
- `003_stock_transfers.sql` records new transfers and their paired movement IDs. Legacy movements are not backfilled because the old rows do not reliably identify transfer pairs.
- `004_order_payment_authorization.sql` records who created an order and who submitted a payment proof for customer-level authorization.
- `005_order_stock_reservations.sql` ties order-driven reservations to their order so cancellation releases only that order's stock.
- `006_two_factor_login_challenges.sql` stores short-lived hashed 2FA login challenges.

## Security review fixes

| Area | Fix |
|---|---|
| JWT signing | Production startup now rejects missing or known example secrets and requires a configured secret of at least 32 characters. |
| Permission assignment | Organization admins cannot grant `platform.*` permissions when creating users or changing permissions. |
| Stock transfers | Transfers verify product, batch, and warehouse ownership, lock and check available source stock, and reject same-warehouse or invalid transfers. |
| Orders | Organization types are loaded from PostgreSQL, the buyer is derived from the authenticated user, and prices, tax, and product details are taken from the seller's active catalog. |
| Payments | Order payment data is scoped to an order party; proof submission is limited to the buyer/order creator, and verification to the seller or platform admin. |
| Account access | Deactivation revokes sessions and blocks login/refresh; logout revokes its refresh-token session, and expired sessions cannot refresh. |
| 2FA login | A single-use, five-minute server-side challenge is issued only after password verification; login accepts that challenge instead of a user ID. |
| User transfers | Only platform admins can change a user's organization; org admins cannot move users across tenant boundaries. |

## Verification

- `pnpm test`: 265 tests passed across 25 files.
- Backend type-check and frontend production build passed; Docker Compose configuration and `docs/openapi.json` are valid.
- Repository lint and full frontend type-check still report existing diagnostics. Live Docker/database checks were not run.
- Apply all SQL migrations and rebuild the Docker services to use these source changes. Production deployments must configure a unique `JWT_SECRET` with at least 32 characters.
