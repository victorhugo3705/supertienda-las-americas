/*
  # Add sold_by_weight to sale_items

  Adds a boolean column `sold_by_weight` to sale_items to track which items
  were sold using variable price entry (products like BAZAR, FRUTAS Y VERDURAS,
  POLLO, etc.). This allows the profit calculation to always apply a 20% margin
  for these items instead of relying on the stored unit_cost (which may be 0 or
  incorrect for variable-price products).

  1. Changes
    - `sale_items`: add `sold_by_weight boolean DEFAULT false`
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sale_items' AND column_name = 'sold_by_weight'
  ) THEN
    ALTER TABLE sale_items ADD COLUMN sold_by_weight boolean DEFAULT false;
  END IF;
END $$;
