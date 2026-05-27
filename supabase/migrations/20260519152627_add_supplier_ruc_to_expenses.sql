/*
  # Add supplier_ruc to expenses table

  The ATS report needs the supplier RUC for each purchase/expense entry.
  This adds a supplier_ruc column to the expenses table so users can enter
  the RUC when registering expenses, enabling complete ATS generation.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'supplier_ruc'
  ) THEN
    ALTER TABLE expenses ADD COLUMN supplier_ruc text DEFAULT '';
  END IF;
END $$;
