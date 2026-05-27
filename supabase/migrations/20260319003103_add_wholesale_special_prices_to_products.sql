/*
  # Add wholesale and special prices to products

  1. Changes to `products` table
    - Add `price_wholesale` column (numeric) - Price for wholesale customers
    - Add `price_special` column (numeric) - Special promotional price
  
  2. Notes
    - Both fields are optional (nullable)
    - Default value is 0 for both fields
    - These prices will be used in point of sale for different customer types
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'price_wholesale'
  ) THEN
    ALTER TABLE products ADD COLUMN price_wholesale numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'price_special'
  ) THEN
    ALTER TABLE products ADD COLUMN price_special numeric DEFAULT 0;
  END IF;
END $$;
