-- Catalog prices are shown as whole rupees when there are no paisa ("460", not "460.00").
-- Order totals and tax stay exact to the paisa: they are accounting records.
UPDATE products SET price = regexp_replace(price, '\.0{1,2}$', '') WHERE price ~ '\.0{1,2}$';
UPDATE price_tiers SET unit_price = regexp_replace(unit_price, '\.0{1,2}$', '') WHERE unit_price ~ '\.0{1,2}$';
