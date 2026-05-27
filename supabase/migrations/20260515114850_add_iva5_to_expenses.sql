/*
  # Agregar campos IVA 5% a la tabla expenses

  ## Cambios
  - Nueva columna `iva5_amount` en `expenses`: monto de IVA al 5% (facturas con múltiples tasas)
  - Nueva columna `iva_amount_15` como alias para claridad (renombrado lógico, no físico)
  - Nueva columna `subtotal_iva5` para la base gravada al 5%

  ## Notas
  - Ecuador tiene facturas con IVA 5% y 15% simultáneamente (ej: ferreterías con materiales de construcción)
  - Los campos son opcionales (NULL si la factura solo tiene una tasa de IVA)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'iva5_amount'
  ) THEN
    ALTER TABLE expenses ADD COLUMN iva5_amount numeric(10,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'subtotal_iva5'
  ) THEN
    ALTER TABLE expenses ADD COLUMN subtotal_iva5 numeric(10,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'subtotal_iva15'
  ) THEN
    ALTER TABLE expenses ADD COLUMN subtotal_iva15 numeric(10,2) DEFAULT 0;
  END IF;
END $$;
