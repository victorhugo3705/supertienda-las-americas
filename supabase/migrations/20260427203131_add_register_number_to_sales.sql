/*
  # Add register_number to sales table

  ## Summary
  Adds `register_number` to the `sales` table so each sale is associated
  with the specific cash register (Caja 1, 2, 3) that processed it.
  This allows filtering sales per register in reports and cash register closings.

  ## Changes
  - `sales.register_number` (integer, default 1) — which cash register processed this sale
  - Index added for fast filtering by register
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'register_number'
  ) THEN
    ALTER TABLE sales ADD COLUMN register_number integer NOT NULL DEFAULT 1;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_sales_register_number ON sales (register_number);
