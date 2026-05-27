/*
  # Add invoice_number to supplier_credit_notes

  Adds a direct invoice_number field to supplier_credit_notes so we can
  look up all product_entries for a given invoice when applying the credit note.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'supplier_credit_notes' AND column_name = 'invoice_number'
  ) THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN invoice_number text;
  END IF;
END $$;
