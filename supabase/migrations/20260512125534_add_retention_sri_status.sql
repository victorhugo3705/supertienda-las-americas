/*
  # Agregar estado SRI de retención a product_entries

  ## Descripción
  Añade el campo `retention_sri_status` a la tabla `product_entries` para rastrear
  el estado de la retención electrónica en el SRI: sin procesar, aprobado o rechazado.

  ## Cambios
  - `retention_sri_status` text: 'sin_procesar' | 'aprobado' | 'rechazado'
    - DEFAULT 'sin_procesar' cuando la retención ha sido calculada
    - NULL cuando aún no se ha calculado ninguna retención

  ## Notas
  - Este campo se actualiza manualmente por el usuario o automáticamente
    al verificar con el SRI en el futuro.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_sri_status'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_sri_status text DEFAULT NULL;
  END IF;
END $$;
