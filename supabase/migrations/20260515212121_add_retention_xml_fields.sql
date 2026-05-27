/*
  # Agregar campos XML para comprobante de retención electrónico SRI

  1. Cambios en product_entries
    - `retention_xml` (text): XML del comprobante de retención generado
    - `retention_clave_acceso` (text): Clave de acceso de 49 dígitos del comprobante
    - `retention_numero_autorizacion` (text): Número de autorización del SRI
    - `retention_fecha_autorizacion` (text): Fecha de autorización por el SRI
    - `retention_xml_respuesta` (text): Respuesta XML cruda del SRI

  2. Sin cambios en seguridad (hereda las políticas existentes de product_entries)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_xml'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_xml text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_clave_acceso'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_clave_acceso text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_numero_autorizacion'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_numero_autorizacion text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_fecha_autorizacion'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_fecha_autorizacion text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_xml_respuesta'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_xml_respuesta text;
  END IF;
END $$;
