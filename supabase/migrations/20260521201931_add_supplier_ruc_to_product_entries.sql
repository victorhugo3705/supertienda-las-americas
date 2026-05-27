/*
  # Add supplier_ruc to product_entries

  Adds the supplier_ruc column to product_entries so that
  the SRI XML import modal can store the supplier's RUC
  alongside the entry record.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'supplier_ruc'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN supplier_ruc text DEFAULT '';
  END IF;
END $$;
