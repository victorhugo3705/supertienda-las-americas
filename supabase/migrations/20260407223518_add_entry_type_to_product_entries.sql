/*
  # Add entry_type column to product_entries

  1. Changes
    - Add `entry_type` column to `product_entries` table
    - This column will indicate if the entry is for 'frutas_verduras' or 'normal' products
    - Default value is 'normal' for existing entries

  2. Notes
    - This column is used to differentiate between regular product entries and fruit/vegetable entries
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'entry_type'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN entry_type text DEFAULT 'normal';
  END IF;
END $$;