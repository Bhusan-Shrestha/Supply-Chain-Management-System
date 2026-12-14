-- Spread the demo data over the past 10 days and give every demo product and batch an expiry date.
-- Touches only the three demo organizations (pan_vat 'SCMS-TEST-...'). Safe to run again.
BEGIN;

CREATE TEMP TABLE demo_org ON COMMIT DROP AS
  SELECT id FROM organizations WHERE pan_vat LIKE 'SCMS-TEST-%';

-- Each order gets a day 0..10 ago; everything belonging to it moves by the same amount.
CREATE TEMP TABLE shift ON COMMIT DROP AS
  SELECT id AS order_id, order_number,
    created_at - (date_trunc('day', now()) - (((row_number() OVER (ORDER BY order_number) - 1) % 11) || ' days')::interval
                  + interval '1 minute' + (now() - date_trunc('day', now())) * 0.5) AS delta
  FROM orders
  WHERE seller_organization_id IN (SELECT id FROM demo_org) AND buyer_organization_id IN (SELECT id FROM demo_org);
-- Already spread (created before today): leave it alone, so a second run changes nothing.
UPDATE shift s SET delta = interval '0' FROM orders o WHERE o.id = s.order_id AND o.created_at < date_trunc('day', now());

UPDATE orders o SET created_at = o.created_at - s.delta, updated_at = o.updated_at - s.delta FROM shift s WHERE o.id = s.order_id;
UPDATE order_lines t SET created_at = t.created_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE order_status_history t SET created_at = t.created_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE shipments t SET created_at = t.created_at - s.delta, assigned_at = t.assigned_at - s.delta,
  dispatched_at = t.dispatched_at - s.delta, delivered_at = t.delivered_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE claims t SET created_at = t.created_at - s.delta, decided_at = t.decided_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE returns t SET created_at = t.created_at - s.delta, decided_at = t.decided_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE reviews t SET created_at = t.created_at - s.delta FROM shift s WHERE t.order_id = s.order_id;
UPDATE stock_movements t SET created_at = o.created_at FROM shift s JOIN orders o ON o.id = s.order_id
  WHERE t.reference IN (s.order_id::text, s.order_number);

-- Stock receipts and production: one day each, 1..10 days ago.
WITH n AS (SELECT id, row_number() OVER (ORDER BY batch_number) AS i FROM batches WHERE organization_id IN (SELECT id FROM demo_org))
UPDATE batches b SET created_at = now() - ((1 + n.i % 10) || ' days')::interval,
  manufacturing_date = now() - ((11 + n.i % 20) || ' days')::interval,
  expiry_date = now() + ((20 + (n.i * 17) % 340) || ' days')::interval
FROM n WHERE b.id = n.id;
UPDATE stock_movements m SET created_at = b.created_at FROM batches b
  WHERE m.batch_id = b.id AND b.organization_id IN (SELECT id FROM demo_org);
WITH n AS (SELECT id, row_number() OVER (ORDER BY id) AS i FROM production_runs WHERE organization_id IN (SELECT id FROM demo_org))
UPDATE production_runs r SET created_at = now() - ((1 + n.i % 10) || ' days')::interval FROM n WHERE r.id = n.id;

-- Products: listed on different days, all with a manufacture and an expiry date.
WITH n AS (SELECT id, row_number() OVER (ORDER BY sku, organization_id) AS i FROM products WHERE organization_id IN (SELECT id FROM demo_org))
UPDATE products p SET created_at = now() - ((n.i % 11) || ' days')::interval,
  manufacturing_date = current_date - (11 + n.i % 20)::int,
  expiry_date = current_date + (30 + (n.i * 23) % 340)::int
FROM n WHERE p.id = n.id;

COMMIT;
