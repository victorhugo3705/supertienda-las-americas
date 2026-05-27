/*
  # Add price_box column to products

  ## Summary
  Adds a new `price_box` column to the products table to allow selling products
  by the box/pack (paca/caja) at a specific price per box.

  ## Changes
  - `products` table: adds `price_box` (numeric, default 0) — price per full box/pack

  ## Notes
  - This price is separate from unit price and allows cashiers to ring up a full
    box at the POS using the new "CAJA" price type
  - The profit % per box can be calculated from unit_cost * units_per_box vs price_box
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'price_box'
  ) THEN
    ALTER TABLE products ADD COLUMN price_box numeric DEFAULT 0;
  END IF;
END $$;
