/*
  # Add Inventory Password Field

  1. Changes
    - Add `inventory_password` field to `users` table
    - This password grants access to the main Inventory module
    - Once in Inventory, users can then access Exhibition or Warehouse sub-modules
  
  2. Notes
    - This creates a hierarchy: Inventory (main) -> Exhibition/Warehouse (sub-modules)
    - Existing exhibition_password and warehouse_password fields remain for sub-module access
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'inventory_password'
  ) THEN
    ALTER TABLE users ADD COLUMN inventory_password text;
  END IF;
END $$;