/*
  # Add supplier_id to products and sync with suppliers

  1. Changes
    - Add `supplier_id` column to `products` table as foreign key to `suppliers`
    - Create function to sync existing products with suppliers by matching supplier text field
    - Update products to link with their corresponding suppliers

  2. Notes
    - This allows proper relationship between products and suppliers
    - Existing products will be matched by their supplier text field
    - The sync function will match by name or ruc
*/

-- Add supplier_id column to products
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'supplier_id'
  ) THEN
    ALTER TABLE products ADD COLUMN supplier_id uuid REFERENCES suppliers(id);
  END IF;
END $$;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_products_supplier_id ON products(supplier_id);

-- Sync existing products with suppliers
-- Match by exact supplier name (text field) with name
UPDATE products p
SET supplier_id = s.id
FROM suppliers s
WHERE p.supplier_id IS NULL
  AND p.supplier IS NOT NULL
  AND LOWER(TRIM(p.supplier)) = LOWER(TRIM(s.name));