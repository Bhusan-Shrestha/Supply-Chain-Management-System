# SCMS API endpoint reference

Generated from `backend/src/routes`. API base: `http://localhost:4000` (or `/api/v1` through the frontend at port 3000). "signed in" means a valid access token; a permission means the user must also hold it.

## Sign in and accounts

| Method | Path | Who |
|---|---|---|
| POST | `/api/v1/auth/login` | public |
| GET | `/api/v1/auth/google` | public |
| POST | `/api/v1/auth/google` | public |
| POST | `/api/v1/auth/refresh` | public |
| POST | `/api/v1/auth/logout` | public |
| POST | `/api/v1/auth/register/organization` | public |
| POST | `/api/v1/auth/verify-email` | public |
| POST | `/api/v1/auth/request-verify-email` | public |
| POST | `/api/v1/auth/forgot-password` | public |
| POST | `/api/v1/auth/reset-password` | public |
| POST | `/api/v1/auth/reset-password/check` | public |

## My profile

| Method | Path | Who |
|---|---|---|
| POST | `/api/v1/me/password` | signed in |
| PUT | `/api/v1/me` | signed in (changing the email also needs `currentPassword`) |
| POST | `/api/v1/me/delete` | signed in, confirms the password |

## Organizations

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/organizations` | signed in |
| GET | `/api/v1/organizations/directory` | signed in |
| GET | `/api/v1/organizations/:id` | signed in |
| PUT | `/api/v1/organizations/:id` | `org.update` |

## Catalog: products, item types, categories, batches, price tiers

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/products` | signed in |
| POST | `/api/v1/products` | `product.create` |
| GET | `/api/v1/products/:id` | signed in |
| PUT | `/api/v1/products/:id` | `product.update` |
| DELETE | `/api/v1/products/:id` | `product.delete` |
| GET | `/api/v1/item-types` | signed in |
| POST | `/api/v1/item-types` | `product.create` |
| DELETE | `/api/v1/item-types/:id` | `product.delete` |
| GET | `/api/v1/categories` | signed in |
| POST | `/api/v1/categories` | `product.create` |
| PUT | `/api/v1/categories/:id` | `product.update` |
| DELETE | `/api/v1/categories/:id` | `product.delete` |
| PUT | `/api/v1/price-tiers/:id` | `product.update` |
| DELETE | `/api/v1/price-tiers/:id` | `product.delete` |
| PUT | `/api/v1/batches/:id` | `batch.manage` |
| DELETE | `/api/v1/batches/:id` | `batch.manage` |
| GET | `/api/v1/batches` | `product.view` |
| POST | `/api/v1/batches` | `batch.manage` |
| GET | `/api/v1/price-tiers` | `product.view` |
| POST | `/api/v1/price-tiers` | `product.create` |
| GET | `/api/v1/products/:productId/images` | signed in |
| POST | `/api/v1/products/:productId/images` | `product.update` |
| DELETE | `/api/v1/products/images/:imageId` | `product.update` |
| POST | `/api/v1/products/images/:imageId/primary` | `product.update` |

## Inventory and stock

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/stock/balances` | signed in |
| GET | `/api/v1/stock/movements` | signed in |
| POST | `/api/v1/stock/movements` | `stock.adjust` |
| POST | `/api/v1/stock/reservations` | `stock.adjust` |
| GET | `/api/v1/stock/reservations` | signed in |
| POST | `/api/v1/stock/reservations/:id/release` | `stock.adjust` |
| GET | `/api/v1/stock/near-expiry` | signed in |

## Orders, cart, claims and returns

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/orders` | signed in |
| GET | `/api/v1/orders/:id` | signed in |
| GET | `/api/v1/orders/:id/tracking` | signed in |
| POST | `/api/v1/orders` | `order.create` |
| POST | `/api/v1/orders/:id/approve` | `order.approve` |
| POST | `/api/v1/orders/:id/reject` | `order.reject` |
| POST | `/api/v1/orders/:id/cancel` | `order.cancel` |
| POST | `/api/v1/orders/:id/process` | `order.process` |
| POST | `/api/v1/orders/:id/ship` | `order.process` |
| POST | `/api/v1/orders/:id/receive` | `order.receive` |
| POST | `/api/v1/orders/:id/complete` | `order.process` |
| POST | `/api/v1/orders/:id/reopen` | `order.cancel` |
| GET | `/api/v1/cart` | signed in |
| POST | `/api/v1/cart` | `order.create` |
| POST | `/api/v1/cart/lines` | `order.create` |
| DELETE | `/api/v1/cart/lines/:productId` | signed in |
| POST | `/api/v1/orders/:id/claims` | signed in |
| GET | `/api/v1/orders/:id/claims` | signed in |
| POST | `/api/v1/orders/:id/returns` | `return.request` |

## Shipments

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/shipments` | signed in |
| POST | `/api/v1/shipments` | `shipment.create` |
| GET | `/api/v1/shipments/:id` | signed in |
| POST | `/api/v1/shipments/:id/assign` | `shipment.assign` |
| POST | `/api/v1/shipments/:id/dispatch` | `shipment.dispatch` |
| POST | `/api/v1/shipments/:id/deliver` | `shipment.deliver` |
| POST | `/api/v1/shipments/:id/return` | `shipment.deliver` |

## Returns

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/returns` | `return.view` |
| POST | `/api/v1/returns/:id/decide` | `return.decide` |

## Claims

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/claims` | `return.view` |
| POST | `/api/v1/claims` | `return.request` |
| POST | `/api/v1/claims/:id/decide` | `return.decide` |

## Bills of materials

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/boms` | `bom.manage` |
| POST | `/api/v1/boms` | `bom.manage` |
| DELETE | `/api/v1/boms/:id` | `bom.manage` |

## Production

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/production` | `production.view` |
| GET | `/api/v1/production/:id` | `production.view` |
| POST | `/api/v1/production` | `production.run` |

## Notifications

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/notifications` | signed in |
| POST | `/api/v1/notifications/read-all` | signed in |
| POST | `/api/v1/notifications/:id/read` | signed in |

## Dashboard, exports and reviews

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/dashboards/organization` | `dashboard.view` |
| GET | `/api/v1/exports` | `report.export` |
| POST | `/api/v1/exports` | `report.export` |
| GET | `/api/v1/exports/:id/download` | `report.export` |
| DELETE | `/api/v1/exports/:id` | `report.export` |
| GET | `/api/v1/reviews` | signed in |
| POST | `/api/v1/reviews` | `product.view` |
| POST | `/api/v1/reviews/:id/reply` | `review.reply` |

## Files and images

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/files/public/product-images/:imageId` | public |
| POST | `/api/v1/files/upload/direct` | signed in |

## Reference data and addresses

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/reference/districts` | signed in |
| GET | `/api/v1/reference/marketplace` | signed in |
| GET | `/api/v1/addresses` | signed in |
| POST | `/api/v1/addresses` | `address.manage` |
| PUT | `/api/v1/addresses/:id` | `address.manage` |
| DELETE | `/api/v1/addresses/:id` | `address.manage` |

## Trade rules (read only)

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/trade-rules` | signed in |

## Chat

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/chat/people` | signed in |
| GET | `/api/v1/chat/conversations` | signed in |
| GET | `/api/v1/chat/messages/:userId` | signed in |
| POST | `/api/v1/chat/messages/:userId` | signed in |
| GET | `/api/v1/chat/products` | signed in |
| GET | `/api/v1/chat/products/:productId` | signed in |

## Payments and credit

Online payment goes through Khalti or eSewa (`gateway` in the pay body, default `khalti`). Khalti answers with a `paymentUrl`; eSewa answers with a `formUrl` and signed `fields` that the browser posts. Either way the server asks the gateway before it counts a payment.

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/orders/:id/payments` | signed in (buyer or seller of the order) |
| POST | `/api/v1/orders/:id/pay` | `order.create` (buyer; body `kind` full, advance or balance, and `gateway` khalti or esewa) |
| POST | `/api/v1/orders/:id/payments/cash` | `order.process` (seller records cash received) |
| POST | `/api/v1/payments/verify` | signed in (buyer or seller; body `pidx`, the Khalti pidx or the eSewa reference) |
| POST | `/api/v1/payments/:id/refund` | `order.approve` (Khalti is refunded through Khalti; eSewa and cash are only recorded) |
| GET | `/api/v1/credit` | signed in (own terms, what is owed and what buyers owe) |
| GET | `/api/v1/credit/offer/:sellerId` | signed in |
| PUT | `/api/v1/credit/terms` | `order.approve` |

## AI assistant

Read-only questions about the signed-in organization's own orders, stock and credit. Needs an organization.

| Method | Path | Who |
|---|---|---|
| GET | `/api/v1/assistant/messages` | signed in, in an organization |
| POST | `/api/v1/assistant/messages` | signed in, in an organization (rate limited) |
| DELETE | `/api/v1/assistant/messages` | signed in, in an organization |

## Health

| Method | Path | Who |
|---|---|---|
| GET | `/health/ready` | public |
| GET | `/api/v1/health/ready` | public |
| GET | `/api/v1/live` | public |
