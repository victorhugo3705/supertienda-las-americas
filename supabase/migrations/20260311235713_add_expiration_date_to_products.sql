/*
  # Add expiration date field to products table

  1. Changes
    - Add `expiration_date` field to products table
      - Type: date (nullable, as not all products have expiration dates)
      - This field will store the expiration date for perishable products
  
  2. Notes
    - This field is optional since not all products (e.g., hardware, clothing) have expiration dates
    - Products like food, beverages, and medicines will use this field
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'expiration_date'
  ) THEN
    ALTER TABLE products ADD COLUMN expiration_date date;
  END IF;
END $$;