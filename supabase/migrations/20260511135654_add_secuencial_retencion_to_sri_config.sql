/*
  # Agregar secuencial de retención a configuración SRI

  Añade el campo secuencial_retencion a la tabla sri_configuration
  para llevar el control del número correlativo de comprobantes de retención.
*/
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sri_configuration' AND column_name = 'secuencial_retencion'
  ) THEN
    ALTER TABLE sri_configuration ADD COLUMN secuencial_retencion integer DEFAULT 1;
  END IF;
END $$;
