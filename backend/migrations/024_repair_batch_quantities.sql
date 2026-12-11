-- Older builds could count a batch twice (the batch AND a separate stock-in movement).
-- Make a batch's remaining quantity equal what its own movements say, never below zero.
UPDATE batches b
SET current_quantity = GREATEST(0, m.ledger),
    initial_quantity = GREATEST(b.initial_quantity, GREATEST(0, m.ledger)),
    updated_at = NOW()
FROM (
  SELECT b2.id,
         COALESCE(SUM(CASE WHEN sm.type = 'IN' THEN sm.quantity WHEN sm.type = 'OUT' THEN -sm.quantity ELSE 0 END), 0) AS ledger
  FROM batches b2 LEFT JOIN stock_movements sm ON sm.batch_id = b2.id
  GROUP BY b2.id
) m
WHERE m.id = b.id AND b.current_quantity <> GREATEST(0, m.ledger);
