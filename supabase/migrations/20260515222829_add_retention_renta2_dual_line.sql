/*
  # Agregar segunda línea de retención renta (doble código)

  Permite registrar dos códigos de retención en la fuente simultáneamente en una misma factura.
  Caso de uso: facturas con productos de origen bioacuático/agrícola (código 312A, 1%) 
  mezclados con bienes de mercadería general (código 312, 2%).

  ## Nuevas columnas en product_entries:
    - `retention_renta2_codigo` (text): segundo código SRI (ej: 312)
    - `retention_renta2_porcentaje` (numeric): porcentaje segunda línea
    - `retention_renta2_base` (numeric): base gravada de la segunda línea
    - `retention_renta2_valor` (numeric): valor retenido segunda línea

  ## Nuevas columnas en expenses (mismas):
    - Mismos campos para retención desde egresos
*/

DO $$
BEGIN
  -- product_entries
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='product_entries' AND column_name='retention_renta2_codigo') THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta2_codigo text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='product_entries' AND column_name='retention_renta2_porcentaje') THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta2_porcentaje numeric(5,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='product_entries' AND column_name='retention_renta2_base') THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta2_base numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='product_entries' AND column_name='retention_renta2_valor') THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta2_valor numeric(10,2) DEFAULT 0;
  END IF;

  -- expenses
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta2_codigo') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta2_codigo text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta2_porcentaje') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta2_porcentaje numeric(5,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta2_base') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta2_base numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta2_valor') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta2_valor numeric(10,2) DEFAULT 0;
  END IF;
END $$;
