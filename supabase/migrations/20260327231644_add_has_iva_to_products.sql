/*
  # Add IVA field to products table

  1. Changes
    - Add `has_iva` boolean column to products table
      - Default value: false (products without IVA)
      - Indicates if product has 15% IVA tax
  
  2. Notes
    - Products with IVA symbol (*) in Excel will have has_iva = true
    - Products without symbol will have has_iva = false
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'has_iva'
  ) THEN
    ALTER TABLE products ADD COLUMN has_iva boolean DEFAULT false;
  END IF;
END $$;
