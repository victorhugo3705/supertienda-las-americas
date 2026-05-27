/*
  # Add supplier contact fields to expenses

  Adds address, phone, and email columns to the expenses table
  so users can record full supplier contact info on each expense.

  1. New columns
    - `supplier_address` (text) - supplier street address
    - `supplier_phone` (text) - supplier phone / mobile
    - `supplier_email` (text) - supplier email address
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'supplier_address') THEN
    ALTER TABLE expenses ADD COLUMN supplier_address text DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'supplier_phone') THEN
    ALTER TABLE expenses ADD COLUMN supplier_phone text DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'supplier_email') THEN
    ALTER TABLE expenses ADD COLUMN supplier_email text DEFAULT '';
  END IF;
END $$;
