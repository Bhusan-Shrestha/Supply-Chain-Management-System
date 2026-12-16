# SCMS architecture

Live: https://scms.bhusanshrestha.com.np

## Tiers

```
Browser
  │ HTTPS
Presentation   Next.js 16, React 19, Tailwind 4, TanStack Query, React Hook Form + Zod   (Vercel)
  │ /api rewrite, REST/JSON, HttpOnly cookies
Application    Express 5 + TypeScript: middleware → routes → controllers → models/services (Render, Docker)
  │
Data           PostgreSQL (Neon)  MongoDB (Atlas)        Backblaze B2      Redis (Upstash)
               business records   chat, notifications,   images, report    rate-limit counts
                                  order events           files
External       Resend (email), Google sign-in (optional), Khalti and eSewa (online payment),
               NVIDIA / Gemini (AI assistant)
```

Locally, Docker Compose runs the same tiers with MinIO instead of B2 and Mailpit instead of Resend.

## Code layout

| Path | Contents |
|---|---|
| `backend/src/routes` | Endpoints and the permission each needs ([endpoints.md](./endpoints.md)) |
| `backend/src/controllers`, `models`, `services` | Request handling, SQL, shared business steps |
| `backend/migrations` | `001_schema.sql` (the database), `002_payments_credit.sql` (payments, credit terms), `003_esewa.sql` (eSewa channel); applied in order at start-up, each safe to repeat |
| `frontend/src/app` | Pages (`(app)` is the signed-in area) |
| `frontend/src/features`, `components` | Feature and shared UI code |
| `packages/schemas` | Zod schemas used by both sides |

## Roles and permissions

The organization type is the role. `permissionsForOrgType` in `backend/src/utils/permissions.ts` removes what a type cannot do; the server checks the rest on every protected request.

| Operation | Manufacturer | Wholesaler | Retailer |
|---|---|---|---|
| Products, categories, batches, price tiers, review replies | Yes | Yes | No |
| Bills of materials and production | Yes | No | No |
| Inventory view and adjustment | Yes | Yes | Yes |
| Place, cancel and receive orders | Yes | Yes | Yes |
| Approve, reject and process orders; create and dispatch shipments | Yes | Yes | No |
| File claims and returns | Yes | Yes | Yes |
| Decide claims and returns | Yes | Yes | No |
| Reviews, dashboard, reports, chat, notifications, own account | Yes | Yes | Yes |

## Trade rules and orders

- Manufacturer sells to manufacturer or wholesaler. Wholesaler sells to wholesaler or retailer. The server rejects other pairs.
- Creating an order prices each line from the seller's catalog, adds VAT and reserves stock in one transaction. An idempotency key stops duplicates.
- Status flow: `Pending → Approved → Processing → Shipped → Received → Completed`.
  `Rejected` and `Cancelled` are possible before shipping and release the reserved stock. A cancelled order can be reopened.
- A short receipt is recorded as a discrepancy and the order stays `Shipped`.

## Payments and credit

- Each order has a payment method: `online` (all now), `credit` (half now, half within the seller's days, 30 by default) or `cod` (cash on delivery). Payments are rows in `payments` with a kind (`full`, `advance`, `balance`) and a channel (`khalti`, `esewa`, `cash`).
- Online orders start as `awaiting` and stay hidden from the seller until the first payment is confirmed. An unpaid order is cancelled after about an hour.
- Khalti: the server creates the payment and the buyer is sent to Khalti. eSewa: the server signs a form (HMAC-SHA256) and the browser posts it; our payment id is the eSewa reference. In both cases the return page only passes a reference; the server asks the gateway for the real status and amount before it marks anything paid. A payment counts once; a second payment of the same kind is refunded (Khalti) or flagged for a manual refund (eSewa).
- Khalti can refund by API. eSewa has no refund call: a seller's refund on an eSewa or cash payment is recorded and the money is returned by hand.
- Test mode: Khalti `dev.khalti.com`, eSewa `EPAYTEST` merchant. No real money moves.

## AI assistant

`backend/src/services/assistant.service.ts`. The model (NVIDIA first, Gemini as fallback) gets read-only tools for orders, counts, products and stock, top partners and credit. The organization comes from the session, never from the model. Hidden "thinking" is switched off and the first step must read data, so answers take about 2 to 4 seconds; answers that cite an order not found in the tool results are rejected. Chat history is kept 30 days in MongoDB.

## Security

Argon2id password hashes; 15-minute access token and 7-day refresh token in cookies; CSRF double-submit; Helmet headers; CORS allow-list; rate limits; account lock after five failed logins; parameterised SQL; organization checks in queries; image uploads checked by size, type and content; secrets only in environment variables.
