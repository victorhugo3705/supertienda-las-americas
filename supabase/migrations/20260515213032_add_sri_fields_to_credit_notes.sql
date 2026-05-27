/*
  # Agregar campos SRI electrónico a tablas de notas de crédito

  1. customer_credit_notes — nuevas columnas:
    - `xml_generado` (text): XML del comprobante electrónico tipo 04
    - `clave_acceso` (text): Clave de acceso de 49 dígitos generada por el sistema
    - `numero_autorizacion` (text): Número de autorización devuelto por el SRI
    - `fecha_autorizacion` (text): Fecha de autorización del SRI
    - `estado_sri` (text): Estado del comprobante en el SRI (sin_procesar, aprobado, rechazado)
    - `xml_respuesta_sri` (text): Respuesta XML cruda del SRI

  2. supplier_credit_notes — mismas columnas
*/

DO $$
BEGIN
  -- customer_credit_notes
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='xml_generado') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN xml_generado text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='clave_acceso') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN clave_acceso text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='numero_autorizacion') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN numero_autorizacion text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='fecha_autorizacion') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN fecha_autorizacion text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='estado_sri') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN estado_sri text DEFAULT 'sin_procesar';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='xml_respuesta_sri') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN xml_respuesta_sri text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='customer_credit_notes' AND column_name='secuencial_nota') THEN
    ALTER TABLE customer_credit_notes ADD COLUMN secuencial_nota integer;
  END IF;

  -- supplier_credit_notes
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='xml_generado') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN xml_generado text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='clave_acceso') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN clave_acceso text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='numero_autorizacion') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN numero_autorizacion text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='fecha_autorizacion') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN fecha_autorizacion text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='estado_sri') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN estado_sri text DEFAULT 'sin_procesar';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='xml_respuesta_sri') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN xml_respuesta_sri text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='supplier_credit_notes' AND column_name='secuencial_nota') THEN
    ALTER TABLE supplier_credit_notes ADD COLUMN secuencial_nota integer;
  END IF;
END $$;

-- Agregar secuencial de notas de crédito a sri_configuration
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sri_configuration' AND column_name='secuencial_nota_credito') THEN
    ALTER TABLE sri_configuration ADD COLUMN secuencial_nota_credito integer DEFAULT 1;
  END IF;
END $$;
