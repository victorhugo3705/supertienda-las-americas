/*
  # Add unit conversion factor to supplier_product_mappings

  ## Summary
  Suppliers often use different units than the store's inventory. For example:
  - Supplier sells "SALCH FRANK EMP 2.27 KG" (1 unit = 2.27 kg = 5 lbs)
  - Store inventory tracks it as "VINESA ITALIANA LBR" (per pound)
  - So 1 supplier unit = 5 inventory units (lbs)

  ## Changes
  - `supplier_product_mappings`: Add `conversion_factor` column (decimal, default 1)
    - Meaning: inventory_units = supplier_quantity × conversion_factor
    - Example: 1 pack of 2.27 kg = 5 lbs → conversion_factor = 5
  - Also adds `conversion_note` (text) for a human-readable explanation like "2.27 kg = 5 lbs"
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'supplier_product_mappings' AND column_name = 'conversion_factor'
  ) THEN
    ALTER TABLE supplier_product_mappings
      ADD COLUMN conversion_factor numeric(10,4) NOT NULL DEFAULT 1;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'supplier_product_mappings' AND column_name = 'conversion_note'
  ) THEN
    ALTER TABLE supplier_product_mappings
      ADD COLUMN conversion_note text DEFAULT '';
  END IF;
END $$;
