/*
  # Agregar has_iva a sale_items

  Agrega el campo has_iva a la tabla sale_items para poder calcular
  correctamente los valores de EXENTO, GRABADO e IVA en facturas y
  vista previa de tickets.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sale_items' AND column_name = 'has_iva'
  ) THEN
    ALTER TABLE sale_items ADD COLUMN has_iva boolean DEFAULT false;
  END IF;
END $$;
