/*
  # Agregar campos ICE e IRBPNR a product_entries

  ## Descripción
  Al importar facturas del SRI, ciertos productos tienen impuestos adicionales
  al IVA: ICE (Impuesto a los Consumos Especiales) e IRBPNR (Impuesto Redimible
  a las Botellas Plásticas No Retornables). Estos valores necesitan guardarse
  por producto para identificar cuáles encarecen el costo de adquisición.

  ## Cambios
  - `ice_valor` (numeric, default 0): Monto de ICE cobrado en este ítem
  - `irbpnr_valor` (numeric, default 0): Monto de IRBPNR cobrado en este ítem
  - `otros_impuestos_valor` (numeric, default 0): Otros impuestos distintos al IVA/ICE/IRBPNR

  ## Notas
  - Ningún campo es obligatorio (retrocompatible con entradas existentes)
  - El costo total del producto = precio_sin_impuesto + ICE + IRBPNR + IVA
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'ice_valor'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN ice_valor numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'irbpnr_valor'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN irbpnr_valor numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'otros_impuestos_valor'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN otros_impuestos_valor numeric DEFAULT 0;
  END IF;
END $$;
