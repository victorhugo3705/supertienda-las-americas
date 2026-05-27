/*
  # Add Custom Profit Percentages to Products

  1. Changes
    - Add `custom_wholesale_profit_percentage` column to products table
      - Allows setting a custom profit percentage for wholesale prices per product
      - If NULL, uses the global system setting
    - Add `custom_special_profit_percentage` column to products table
      - Allows setting a custom profit percentage for special prices per product
      - If NULL, uses the global system setting
  
  2. Notes
    - These fields allow overriding global profit percentages for specific products
    - Useful for products with low margins that need different pricing strategies
    - When NULL, the system falls back to global settings from system_settings table
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'custom_wholesale_profit_percentage'
  ) THEN
    ALTER TABLE products ADD COLUMN custom_wholesale_profit_percentage numeric;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'custom_special_profit_percentage'
  ) THEN
    ALTER TABLE products ADD COLUMN custom_special_profit_percentage numeric;
  END IF;
END $$;

COMMENT ON COLUMN products.custom_wholesale_profit_percentage IS 'Custom profit percentage for wholesale prices. If NULL, uses global setting from system_settings.';
COMMENT ON COLUMN products.custom_special_profit_percentage IS 'Custom profit percentage for special prices. If NULL, uses global setting from system_settings.';