/*
  # Add store fields to system_settings

  system_settings was missing store_name, store_address, store_phone, store_ruc, paper_width,
  and tax_rate columns that the printing code expects.

  1. Changes
    - Add store_name, store_address, store_phone, store_ruc, paper_width, tax_rate columns
    - Populate from sri_configuration if available
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='store_name') THEN
    ALTER TABLE system_settings ADD COLUMN store_name text DEFAULT 'SUPERTIENDA LAS AMERICAS';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='store_address') THEN
    ALTER TABLE system_settings ADD COLUMN store_address text DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='store_phone') THEN
    ALTER TABLE system_settings ADD COLUMN store_phone text DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='store_ruc') THEN
    ALTER TABLE system_settings ADD COLUMN store_ruc text DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='paper_width') THEN
    ALTER TABLE system_settings ADD COLUMN paper_width integer DEFAULT 80;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='system_settings' AND column_name='tax_rate') THEN
    ALTER TABLE system_settings ADD COLUMN tax_rate numeric DEFAULT 15;
  END IF;
END $$;

-- Sync values from sri_configuration into system_settings
UPDATE system_settings ss
SET
  store_name   = COALESCE(NULLIF(ss.store_name, ''), src.razon_social),
  store_address= COALESCE(NULLIF(ss.store_address,''), src.direccion_matriz),
  store_ruc    = COALESCE(NULLIF(ss.store_ruc,''), src.ruc)
FROM sri_configuration src
WHERE src.ruc IS NOT NULL;
