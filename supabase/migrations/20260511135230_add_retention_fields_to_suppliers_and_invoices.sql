/*
  # Agregar campos de retención a proveedores y facturas

  ## Cambios

  ### Tabla: suppliers
  - `supplier_type`: Tipo de contribuyente (persona_natural, sociedad, contribuyente_especial, rise, publico)
  - `activity_type`: Tipo de actividad principal (bienes, servicios, mixto)
  - `obligado_contabilidad`: Si el proveedor está obligado a llevar contabilidad

  ### Tabla: supplier_invoices (product_entries con entry_type de facturas)
  - `retention_base_gravada`: Base imponible gravada para renta
  - `retention_base_iva`: Base de IVA para retención
  - `retention_renta_codigo`: Código SRI de retención en renta (ej: 303, 307, 312...)
  - `retention_renta_porcentaje`: Porcentaje retención renta
  - `retention_renta_valor`: Valor retenido por renta
  - `retention_iva_porcentaje`: Porcentaje retención IVA (0, 30, 70, 100)
  - `retention_iva_valor`: Valor retenido por IVA
  - `retention_numero`: Número del comprobante de retención generado
  - `retention_fecha_emision`: Fecha de emisión de la retención
  - `retention_calculated`: Si ya fue calculada automáticamente
*/

-- Agregar tipo de proveedor a la tabla suppliers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'suppliers' AND column_name = 'supplier_type'
  ) THEN
    ALTER TABLE suppliers ADD COLUMN supplier_type text DEFAULT 'sociedad';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'suppliers' AND column_name = 'activity_type'
  ) THEN
    ALTER TABLE suppliers ADD COLUMN activity_type text DEFAULT 'bienes';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'suppliers' AND column_name = 'obligado_contabilidad'
  ) THEN
    ALTER TABLE suppliers ADD COLUMN obligado_contabilidad boolean DEFAULT true;
  END IF;
END $$;

-- Agregar campos de retención a product_entries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_base_gravada'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_base_gravada numeric(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_base_iva'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_base_iva numeric(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_renta_codigo'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta_codigo text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_renta_porcentaje'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta_porcentaje numeric(5,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_renta_valor'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_renta_valor numeric(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_iva_porcentaje'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_iva_porcentaje numeric(5,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_iva_valor'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_iva_valor numeric(12,2) DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_numero'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_numero text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_fecha_emision'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_fecha_emision date;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'retention_calculated'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN retention_calculated boolean DEFAULT false;
  END IF;
END $$;
