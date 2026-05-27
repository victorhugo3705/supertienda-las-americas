/*
  # Add unit_cost to sale_items

  ## Summary
  Adds a `unit_cost` column to `sale_items` so that profit is calculated
  using the cost at the time of sale, not the current product cost.

  ## Changes
  - `sale_items.unit_cost` (numeric, default 0) — cost per unit at time of sale
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sale_items' AND column_name = 'unit_cost'
  ) THEN
    ALTER TABLE sale_items ADD COLUMN unit_cost numeric(10,2) DEFAULT 0;
  END IF;
END $$;
