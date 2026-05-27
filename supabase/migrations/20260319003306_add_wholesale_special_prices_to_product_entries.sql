/*
  # Add wholesale and special prices to product_entries

  1. Changes to `product_entries` table
    - Add `price_wholesale` column (numeric) - Price for wholesale customers
    - Add `price_special` column (numeric) - Special promotional price
  
  2. Notes
    - Both fields are optional (nullable)
    - Default value is 0 for both fields
    - These prices track historical pricing for each product entry
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'price_wholesale'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN price_wholesale numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'price_special'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN price_special numeric DEFAULT 0;
  END IF;
END $$;
