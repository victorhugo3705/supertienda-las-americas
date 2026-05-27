/*
  # Add needs_review flag to products

  ## Summary
  Adds a boolean column `needs_review` to the products table.
  This flag is set to true when a product is created via the quick-add
  flow in Point of Sale or Quick Product Entry, signaling administrators
  that the product needs its cost, PV price, stock, and barcode reviewed.

  ## Changes
  - products: new column `needs_review` (boolean, default false)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'needs_review'
  ) THEN
    ALTER TABLE products ADD COLUMN needs_review boolean NOT NULL DEFAULT false;
  END IF;
END $$;
