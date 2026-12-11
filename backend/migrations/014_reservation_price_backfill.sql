-- Order stock reservations created before the price snapshot was wired up
-- stored 0.00. Copy the unit price from the matching order line so the
-- reservation value reflects the price the buyer actually paid.
UPDATE stock_reservations r
SET unit_price = ol.unit_price
FROM order_lines ol
WHERE r.order_id = ol.order_id
  AND r.product_id = ol.product_id
  AND r.unit_price = '0.00';
