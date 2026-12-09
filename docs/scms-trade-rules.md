# SCMS trade rules: who sells to whom, and how an order moves

This document describes the buying and selling rules of the Supply Chain Management System in plain text. It covers the five parties, the allowed trades, how an order flows from request to completion, and who is allowed to track what.

## The parties

Manufacturer: makes or produces goods and sells them. A manufacturer can also buy from another manufacturer, for example when one makes raw beans and another turns them into canned beans.

Wholesaler: buys in bulk and resells in smaller lots. A wholesaler buys from manufacturers and from other wholesalers, and sells only to retailers.

Retailer: buys from wholesalers and sells to customers.

Customer: an individual, not an organization. A customer buys from retailers and cannot sell.

Admin: the platform administrator. Admins approve organization accounts and see system-wide figures. They do not buy or sell.

## Allowed trades

Every order has a seller and a buyer. The server accepts an order only if the pair appears in this list.

| Seller | Buyer | Typical case |
| --- | --- | --- |
| Manufacturer | Manufacturer | One manufacturer supplies raw material to another |
| Manufacturer | Wholesaler | Finished goods go into the distribution chain |
| Wholesaler | Wholesaler | A wholesaler tops up stock from another wholesaler |
| Wholesaler | Retailer | Bulk stock goes to a shop |
| Retailer | Customer | The final sale |

Any pair not in the table is rejected. A retailer cannot buy from a manufacturer, a customer cannot buy from a wholesaler, and nobody can order from their own organization. The check runs on the server for every order, so editing the request in the browser does not bypass it.

## What each party buys from and sells to

A manufacturer buys from manufacturers and sells to manufacturers and wholesalers.

A wholesaler buys from manufacturers and wholesalers and sells to wholesalers and retailers.

A retailer buys from wholesalers and sells to customers.

A customer buys from retailers only.

## Prices

Each seller sets their own prices. The buyer pays the price the seller listed for that product, and the price is copied onto the order item when the order is placed. A later price change does not alter an order that already exists.

In the demo version, the vendor fills in three prices on the product (vendor, wholesale and retail) and each tier pays the one meant for it. The target design replaces this with a per-seller price so that every organization controls its own.

## How an order moves

1. The buyer places an order with a chosen seller. The server checks that the pair is allowed, that every quantity is a positive whole number, and that the seller has enough stock.
2. In one database transaction, the server reserves the stock by reducing the seller's quantity, creates the order and its items, and writes the first tracking entry with the status Pending.
3. The seller approves or rejects the order. A buyer can cancel it while it is still Pending, and the reserved stock goes back to the seller.
4. After approval the seller prepares the goods (Processing) and dispatches them (Shipped).
5. The buyer confirms the goods arrived (Received). Only now is the buyer's inventory increased, and the stock record points to the source product and batch.
6. The order is marked Completed once received, and any payment owed is settled.

Every status change adds a row to the tracking history with the status, a remark and the time. A status can move only along a permitted path. Pending can become Approved, Rejected or Cancelled. Approved can become Processing. Processing can become Shipped. Shipped can become Received. Received can become Completed. Rejected, Cancelled and Completed are final.

## Stock rules

Stock never goes below zero. The seller's quantity is locked while an order is being placed, so two buyers cannot take the same units at the same time.

A cancelled or rejected order returns the reserved stock to the seller exactly once.

Each stock change is recorded as a stock movement with the quantity, the reason, the order it came from and the user who caused it.

## Tracking

Tracking has two parts that work differently. Order tracking follows one order through its statuses. Product tracking follows a batch of goods through the hands that held it. Both live on a separate Tracking page, not inside the order table.

### Where the Tracking page is opened from

Every order row for the buyer and the seller has a Track button that opens the page for that order. A customer opens it from My orders. A search box on the same page takes an order number, a batch number or a scanned QR code and opens the matching view. The delivery person opens it from their list of assigned deliveries.

### Order tracking view

The top of the page shows the order number, the buyer, the seller, the order date, the total, the payment method and the current status as a badge.

Under that is the status trail, listed in order. Each stage shows the time it happened, the person who did it and any remark they typed. Stages that have not happened yet are shown greyed out so the reader can see what comes next.

| Stage | Meaning | Who sets it | What happens to stock |
| --- | --- | --- | --- |
| Pending | The order was placed and is waiting for the seller | Set automatically when the buyer orders | Stock is reserved: the seller's quantity goes down |
| Approved | The seller accepted the order | Seller | Nothing changes |
| Rejected | The seller refused the order | Seller, with a reason | Reserved stock returns to the seller |
| Processing | The seller is preparing and packing the goods | Seller | Nothing changes |
| Shipped | The goods were sent out | Seller or the delivery person | Nothing changes |
| Received | The buyer confirmed the goods arrived | Buyer, with the quantity received | The buyer's stock goes up and is linked to the source batch |
| Completed | The order is closed and payment is settled | Seller after payment is confirmed | Nothing changes |
| Cancelled | The buyer withdrew the order | Buyer, only while Pending | Reserved stock returns to the seller |

Below the trail, the page shows the shipment details once the order is Shipped: the date sent, who is carrying it (the seller's own staff or a delivery person), the place it was sent from, the delivery address, the expected arrival date and a shipment note. A shipment can have its own small steps, Dispatched, In transit and Delivered, set by the delivery person. Delivered means the carrier handed the goods over. The order still needs the buyer to press Received before stock changes.

Below the shipment, the items table lists each product, its batch number, the quantity ordered, the quantity shipped, the quantity received and the unit price. If the received quantity is lower than the shipped quantity, the buyer must enter a reason, such as damaged or missing, and the difference is recorded as a discrepancy on the order and in the stock movement history.

At the bottom is the payment line. It shows the method (cash on delivery, advance, credit or partial payment), the amount paid so far and the balance still due.

### What each person can do on the page

The seller sees buttons only for the next valid step: Approve or Reject on a Pending order, Mark processing on an Approved one, Mark shipped on a Processing one, and Confirm payment on a Received one.

The buyer sees Cancel while the order is Pending, and Confirm received once it is Shipped.

The delivery person sees the orders assigned to them and can set Dispatched, In transit and Delivered, and add a note.

The admin can read any order but changes nothing here.

Buttons for steps that are not allowed are not shown, and the server rejects them anyway if someone sends the request by hand.

### Product tracking view

This view answers the question "where did this batch come from and where is it now?". It opens from a batch number, a product page or a QR code on the product.

The top shows the product name, the batch number, the category, the producing manufacturer, the production date and the expiry date.

Under that is the chain of custody, listed from the first holder to the latest. Each line shows the holder's name and type, the order number that moved the goods to them, the date received and the quantity. A batch made by one manufacturer and bought by another manufacturer to make a new product appears as a link to the new batch, so the raw material can be followed into the finished goods.

Next to each holder the page shows how much of the batch they still hold and how much they have passed on. Adding up the holders always gives the quantity originally produced, less anything sold to customers, damaged or expired.

### Who sees what

The buyer and the seller of an order can see its whole status trail, shipment and items. The admin can see any order. Other organizations cannot see it, and an organization sees only its own orders in the chain, never orders between two other parties.

In product tracking, an organization sees the full chain for batches it has held, with prices hidden for trades it was not part of. A customer sees the origin, the batch and expiry, and a short list of steps such as made, sent to a wholesaler, sent to a retailer and sold. Customers do not see prices, quantities or contact details of the organizations in between.

### Notifications

Every status change creates an in-app notification for the other side of the order. The buyer is told when an order is approved, rejected, processing and shipped. The seller is told when an order is placed, cancelled, received and when a discrepancy is reported.

### Data the tracking page needs

An order_tracking table with the order, the status, the user who made the change, the remark and the time. A shipments table with the order, the carrier or delivery person, the source warehouse, the delivery address, the dispatch date, the expected date and the shipment status. A batches table with the product, the batch number, the producing organization and the production and expiry dates. A stock_movements table with the product, the batch, the quantity, the reason, the order and the user. An order_items table that stores ordered, shipped and received quantities. A notifications table for the in-app messages.

### Tracking endpoints

GET /orders/:id/tracking returns the trail, the shipment and the items, and only for the buyer, the seller and the admin.

PATCH /orders/:id/status moves an order to its next status and checks the allowed path, the caller's role and the order's current state.

PATCH /shipments/:id/status updates the shipment step and is limited to the assigned delivery person and the seller.

GET /batches/:batchNo/trace returns the batch details and chain of custody, filtered by the caller's role.

GET /tracking/search?q= finds an order or batch from a number or scanned code.

### Edge cases to handle

An order the seller rejects or the buyer cancels returns its reserved stock once and only once, even if the request is sent twice.

A partial delivery leaves the order in Shipped until the remaining quantity is received or the seller closes it with a note.

A buyer who reports damaged goods keeps the order open until the seller replies, and the stock added to the buyer is only the good quantity.

A returned product after delivery creates a return record linked to the original order and moves stock back through a stock movement, instead of editing the old order.

## Current status vs. the specification

The codebase implements the full trade rule specification. All gaps from the original demo have been addressed:

| Gap (original demo) | Status in current code |
|---------------------|----------------------|
| Only one seller role per buyer role | **Fixed.** All five allowed trade pairs are enforced server-side: Manufacturer→Manufacturer, Manufacturer→Wholesaler, Wholesaler→Wholesaler, Wholesaler→Retailer, Retailer→Customer. |
| Order statuses limited to Pending/Confirmed/Shipped/Delivered/Cancelled | **Fixed.** Full lifecycle: Pending → Approved/Rejected/Cancelled → Processing → Shipped → Received → Completed. |
| No transition rules | **Fixed.** `transitionStatus` enforces the allowed path and validates actor, permission, and organization scope. |
| Buyer's inventory credited at Confirmed | **Fixed.** Inventory is credited at **Received** status, linked to the source batch. |
| Quantities not checked for positive | **Fixed.** Order line quantities must be positive integers (1 to 1,000,000). |
| Any user can read any order's tracking history | **Fixed.** `getTracking` and `trackingSearch` are scoped to the caller's organization and role. |
| No separate Tracking page | **Fixed.** Tracking endpoints exist: `GET /orders/:id/tracking`, `GET /orders/:id/tracking/search`, batch trace endpoints. |
| Pricing set by vendor for all tiers | **Fixed.** `priceOrderLines` derives server-calculated prices from the seller's active catalog. |
| One batch number per product | **Fixed.** Batches are tracked separately via the `batches` table and `stock movements` reference batch numbers. |

## What is needed for a production-ready supply chain management system

The trade rules are implemented and enforced. To move from a development stack to a production supply chain system, the following operational items should be added:

### 1. Production deployment
- **CI/CD pipeline:** GitHub Actions or similar for lint, typecheck, test, build, and deploy on push to main.
- **Infrastructure as Code:** Terraform or AWS CloudFormation for VPC, RDS PostgreSQL, DocumentDB/MongoDB, MinIO/S3, and ECS/EKS deployment.
- **Secrets management:** AWS Secrets Manager or Parameter Store for database passwords, JWT secrets, and API keys. Never commit `.env` files with real values.
- **TLS/HTTPS:** Load balancer with TLS termination, ACM certificates, and HTTPS enforcement.

### 2. Security hardening
- **Rate limiting:** Reintroduce rate limiting at the API gateway or ALB level (WAF) for login, registration, and password reset endpoints.
- **IP restriction:** Reintroduce IP allowlisting/denylisting at the security group or WAF level if needed for enterprise deployments.
- **2FA / MFA:** Reintroduce TOTP-based two-factor authentication for privileged accounts (platform admins, org admins).
- **Audit logging:** All state changes are already audited. Ensure audit logs are retained and shipped to a SIEM.
- **Session security:** Rotate signing keys periodically, enforce short access token TTL (15 min), and use refresh token rotation (already implemented).

### 3. Reliability and observability
- **Health checks:** `/health/live` and `/health/ready` are implemented. Configure ALB target group health checks against them.
- **Metrics:** Prometheus metrics endpoint exists at `/metrics`. Configure scraping and alerting (CPU, memory, error rate, latency).
- **Logging:** Structured JSON logs via `pino`. Ship to CloudWatch Logs or ELK.
- **Database backups:** Automated RDS snapshots and point-in-time recovery for PostgreSQL.
- **Multi-AZ deployment:** Run backend and frontend across multiple availability zones.

### 4. Data integrity
- **Foreign keys and constraints:** All tables have foreign keys and check constraints. Enforce `ON DELETE CASCADE` where appropriate.
- **Transactions:** Multi-module operations use PostgreSQL transactions with advisory locks for migrations.
- **Outbox pattern:** The outbox table and worker provide reliable post-commit event processing (email jobs, notifications).
- **Idempotency:** Order creation uses idempotency keys to prevent duplicate orders on retry.

### 5. Trade rule enhancements (future)
- **Volume discounts:** Tier-based pricing per seller organization.
- **Credit limits:** Per-buyer credit limits enforced at order approval.
- **Partial deliveries:** Support for partial shipment and receipt with discrepancy tracking (already implemented).
- **Returns and credit notes:** Return workflow with credit note issuance (already implemented).
- **FEFO allocation:** First-expired-first-out stock allocation (already implemented).
- **Batch traceability:** Full chain-of-custody tracking for batches (already implemented).

