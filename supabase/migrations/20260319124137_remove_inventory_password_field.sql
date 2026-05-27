/*
  # Remove deprecated inventory_password field

  1. Changes
    - Remove the `inventory_password` column from `users` table
    - This field is no longer needed as we now use separate passwords for exhibition and warehouse inventory modules

  2. Notes
    - All existing inventory_password values have been migrated to exhibition_password and warehouse_password
    - This ensures backward compatibility while cleaning up deprecated fields
*/

-- Remove the deprecated inventory_password column
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'inventory_password'
  ) THEN
    ALTER TABLE users DROP COLUMN inventory_password;
  END IF;
END $$;
