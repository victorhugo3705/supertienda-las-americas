/*
  # Add Profit Percentage Settings

  1. Changes to Tables
    - Add `wholesale_profit_percentage` column to `system_settings`
    - Add `special_profit_percentage` column to `system_settings`
    - Remove `tax_rate` column from `system_settings`
  
  2. Details
    - wholesale_profit_percentage: Percentage of profit margin for wholesale price (default 8%)
    - special_profit_percentage: Percentage of profit margin for special price (default 8%)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'system_settings' AND column_name = 'wholesale_profit_percentage'
  ) THEN
    ALTER TABLE system_settings ADD COLUMN wholesale_profit_percentage decimal(5,2) DEFAULT 8;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'system_settings' AND column_name = 'special_profit_percentage'
  ) THEN
    ALTER TABLE system_settings ADD COLUMN special_profit_percentage decimal(5,2) DEFAULT 8;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'system_settings' AND column_name = 'tax_rate'
  ) THEN
    ALTER TABLE system_settings DROP COLUMN IF EXISTS tax_rate;
  END IF;
END $$;