/*
  # Change boxes_or_packs to numeric in product_entries and multi_product_invoices

  ## Problem
  SRI imported invoices can have fractional quantities (e.g. 5.7 boxes).
  The column was defined as integer, causing "invalid input syntax for type integer" errors.

  ## Changes
  - `product_entries.boxes_or_packs`: integer → numeric(10,4)
  - `multi_product_invoice_items.boxes_or_packs`: integer → numeric(10,4)
*/

ALTER TABLE product_entries
  ALTER COLUMN boxes_or_packs TYPE numeric(10,4) USING boxes_or_packs::numeric(10,4);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'multi_product_invoice_items' AND column_name = 'boxes_or_packs'
  ) THEN
    ALTER TABLE multi_product_invoice_items
      ALTER COLUMN boxes_or_packs TYPE numeric(10,4) USING boxes_or_packs::numeric(10,4);
  END IF;
END $$;
