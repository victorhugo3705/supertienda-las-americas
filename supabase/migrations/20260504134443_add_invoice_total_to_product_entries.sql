/*
  # Add invoice_total_oficial column to product_entries

  Stores the official VALOR TOTAL from the SRI XML invoice so the
  displayed total matches the physical invoice exactly, avoiding
  rounding drift when summing individual item values.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'invoice_total_oficial'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN invoice_total_oficial numeric(12,2) DEFAULT NULL;
  END IF;
END $$;
