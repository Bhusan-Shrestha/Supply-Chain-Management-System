-- Product images: up to 2 photos per product for buyers to see what they're buying
-- Stores MinIO object names; image_url is generated via presigned URLs at read time
CREATE TABLE IF NOT EXISTS product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  object_name TEXT NOT NULL,
  image_url TEXT, -- deprecated; generated via presigned URL at read time
  alt_text VARCHAR(200),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_product_images_org ON product_images(organization_id);
CREATE INDEX IF NOT EXISTS idx_product_images_primary ON product_images(product_id, is_primary);

-- Add object_name and purpose columns to files table for MinIO upload tracking
ALTER TABLE files
  ADD COLUMN IF NOT EXISTS object_name TEXT,
  ADD COLUMN IF NOT EXISTS purpose VARCHAR(50);
