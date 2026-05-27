/*
  # Agregar campos de retención a la tabla expenses (Egresos)

  Permite hacer retenciones en la fuente e IVA directamente desde el registro de egresos,
  igual que en las facturas de proveedores.

  1. Nuevas columnas en `expenses`:
    - `retention_calculated` (boolean): indica si se calculó la retención
    - `retention_numero` (text): número del comprobante de retención (EST-PTO-SEQ)
    - `retention_fecha_emision` (text): fecha de emisión del comprobante
    - `retention_base_gravada` (numeric): base gravada para retención en la fuente
    - `retention_base_iva` (numeric): base del IVA para retención IVA
    - `retention_renta_codigo` (text): código SRI de retención renta (ej: 312, 304)
    - `retention_renta_porcentaje` (numeric): porcentaje de retención renta
    - `retention_renta_valor` (numeric): valor retenido en renta
    - `retention_iva_porcentaje` (numeric): porcentaje de retención IVA
    - `retention_iva_valor` (numeric): valor retenido en IVA
    - `retention_sri_status` (text): estado en SRI (sin_procesar, aprobado, rechazado)
    - `retention_xml` (text): XML del comprobante electrónico
    - `retention_clave_acceso` (text): clave de acceso 49 dígitos
    - `retention_numero_autorizacion` (text): número de autorización del SRI
    - `supplier_type` (text): tipo de proveedor (sociedad, persona_natural, etc.)
    - `activity_type` (text): tipo de actividad (bienes, servicios)
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_calculated') THEN
    ALTER TABLE expenses ADD COLUMN retention_calculated boolean DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_numero') THEN
    ALTER TABLE expenses ADD COLUMN retention_numero text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_fecha_emision') THEN
    ALTER TABLE expenses ADD COLUMN retention_fecha_emision text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_base_gravada') THEN
    ALTER TABLE expenses ADD COLUMN retention_base_gravada numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_base_iva') THEN
    ALTER TABLE expenses ADD COLUMN retention_base_iva numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta_codigo') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta_codigo text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta_porcentaje') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta_porcentaje numeric(5,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_renta_valor') THEN
    ALTER TABLE expenses ADD COLUMN retention_renta_valor numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_iva_porcentaje') THEN
    ALTER TABLE expenses ADD COLUMN retention_iva_porcentaje numeric(5,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_iva_valor') THEN
    ALTER TABLE expenses ADD COLUMN retention_iva_valor numeric(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_sri_status') THEN
    ALTER TABLE expenses ADD COLUMN retention_sri_status text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_xml') THEN
    ALTER TABLE expenses ADD COLUMN retention_xml text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_clave_acceso') THEN
    ALTER TABLE expenses ADD COLUMN retention_clave_acceso text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='retention_numero_autorizacion') THEN
    ALTER TABLE expenses ADD COLUMN retention_numero_autorizacion text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='supplier_type') THEN
    ALTER TABLE expenses ADD COLUMN supplier_type text DEFAULT 'sociedad';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='expenses' AND column_name='activity_type') THEN
    ALTER TABLE expenses ADD COLUMN activity_type text DEFAULT 'bienes';
  END IF;
END $$;
