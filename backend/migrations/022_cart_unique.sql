-- One cart per organization. "POST /cart" upserts on organization_id, which needs this index.
DELETE FROM carts c USING carts newer
WHERE c.organization_id = newer.organization_id AND c.updated_at < newer.updated_at;

CREATE UNIQUE INDEX IF NOT EXISTS idx_carts_organization ON carts (organization_id);
