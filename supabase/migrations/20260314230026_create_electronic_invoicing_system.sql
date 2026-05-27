/*
  # Sistema de Facturación Electrónica SRI Ecuador

  1. Nuevas Tablas
    - `sri_configuration`
      - Almacena la configuración del SRI (certificados, credenciales, ambiente)
      - Campos para RUC, razón social, direcciones, etc.
    
    - `invoices`
      - Almacena todas las facturas generadas
      - Incluye información del cliente, productos, totales
      - Estado de autorización del SRI
      - Clave de acceso y número de autorización
    
    - `invoice_items`
      - Detalle de productos por factura
      - Cantidad, precio, descuentos, impuestos
    
    - `customers`
      - Información de clientes para facturación
      - RUC/Cédula, razón social, dirección, email, teléfono

  2. Seguridad
    - RLS habilitado en todas las tablas
    - Solo usuarios autenticados pueden acceder
    - Políticas restrictivas para proteger datos fiscales
*/

-- Tabla de configuración del SRI
CREATE TABLE IF NOT EXISTS sri_configuration (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ruc text NOT NULL,
  razon_social text NOT NULL,
  nombre_comercial text,
  direccion_matriz text NOT NULL,
  direccion_sucursal text,
  obligado_contabilidad boolean DEFAULT true,
  contribuyente_especial text,
  
  -- Configuración técnica
  ambiente text NOT NULL DEFAULT 'pruebas', -- 'pruebas' o 'produccion'
  tipo_emision text NOT NULL DEFAULT 'normal', -- 'normal' o 'contingencia'
  
  -- Certificado digital (almacenado como base64)
  certificado_digital text,
  clave_certificado text, -- Encriptada
  
  -- Numeración de comprobantes
  establecimiento text NOT NULL DEFAULT '001',
  punto_emision text NOT NULL DEFAULT '001',
  secuencial_factura integer DEFAULT 1,
  
  -- URLs del SRI
  url_recepcion text,
  url_autorizacion text,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Tabla de clientes
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_identificacion text NOT NULL DEFAULT 'cedula', -- 'ruc', 'cedula', 'pasaporte'
  identificacion text NOT NULL,
  razon_social text NOT NULL,
  email text,
  telefono text,
  direccion text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(identificacion)
);

-- Tabla de facturas
CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Numeración
  establecimiento text NOT NULL,
  punto_emision text NOT NULL,
  secuencial text NOT NULL,
  numero_factura text NOT NULL, -- Formato completo: 001-001-000000001
  
  -- Clave de acceso (48 dígitos)
  clave_acceso text,
  
  -- Cliente
  customer_id uuid REFERENCES customers(id),
  customer_identificacion text NOT NULL,
  customer_razon_social text NOT NULL,
  customer_email text,
  customer_direccion text,
  
  -- Fechas
  fecha_emision timestamptz NOT NULL DEFAULT now(),
  
  -- Totales
  subtotal_sin_impuestos numeric(10,2) NOT NULL DEFAULT 0,
  subtotal_iva_0 numeric(10,2) DEFAULT 0,
  subtotal_iva numeric(10,2) DEFAULT 0,
  total_descuento numeric(10,2) DEFAULT 0,
  iva_12 numeric(10,2) DEFAULT 0,
  propina numeric(10,2) DEFAULT 0,
  importe_total numeric(10,2) NOT NULL,
  
  -- Estado SRI
  estado text NOT NULL DEFAULT 'pendiente', -- 'pendiente', 'autorizada', 'rechazada', 'error'
  numero_autorizacion text,
  fecha_autorizacion timestamptz,
  ambiente text NOT NULL DEFAULT 'pruebas',
  
  -- XML generado y firmado
  xml_generado text,
  xml_respuesta_sri text,
  mensaje_error text,
  
  -- Venta relacionada
  sale_id uuid REFERENCES sales(id),
  
  -- Auditoría
  created_by uuid REFERENCES users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Tabla de items de factura
CREATE TABLE IF NOT EXISTS invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES invoices(id) ON DELETE CASCADE,
  
  -- Producto
  codigo_principal text NOT NULL,
  codigo_auxiliar text,
  descripcion text NOT NULL,
  cantidad numeric(10,2) NOT NULL,
  precio_unitario numeric(10,2) NOT NULL,
  descuento numeric(10,2) DEFAULT 0,
  precio_total_sin_impuesto numeric(10,2) NOT NULL,
  
  -- Impuestos
  codigo_impuesto text NOT NULL DEFAULT '2', -- 2 = IVA
  codigo_porcentaje text NOT NULL DEFAULT '2', -- 2 = 12%, 0 = 0%
  tarifa numeric(5,2) NOT NULL DEFAULT 12.00,
  base_imponible numeric(10,2) NOT NULL,
  valor_impuesto numeric(10,2) NOT NULL,
  
  created_at timestamptz DEFAULT now()
);

-- Índices para mejorar rendimiento
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_fecha ON invoices(fecha_emision);
CREATE INDEX IF NOT EXISTS idx_invoices_estado ON invoices(estado);
CREATE INDEX IF NOT EXISTS idx_invoices_clave_acceso ON invoices(clave_acceso);
CREATE INDEX IF NOT EXISTS idx_invoices_sale ON invoices(sale_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_customers_identificacion ON customers(identificacion);

-- Habilitar RLS
ALTER TABLE sri_configuration ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;

-- Políticas para sri_configuration
CREATE POLICY "Authenticated users can read SRI configuration"
  ON sri_configuration FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can update SRI configuration"
  ON sri_configuration FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can insert SRI configuration"
  ON sri_configuration FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Políticas para customers
CREATE POLICY "Authenticated users can read customers"
  ON customers FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert customers"
  ON customers FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update customers"
  ON customers FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete customers"
  ON customers FOR DELETE
  TO authenticated
  USING (true);

-- Políticas para invoices
CREATE POLICY "Authenticated users can read invoices"
  ON invoices FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert invoices"
  ON invoices FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update invoices"
  ON invoices FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Políticas para invoice_items
CREATE POLICY "Authenticated users can read invoice items"
  ON invoice_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert invoice items"
  ON invoice_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Función para generar clave de acceso
CREATE OR REPLACE FUNCTION generate_clave_acceso(
  p_fecha date,
  p_tipo_comprobante text,
  p_ruc text,
  p_ambiente text,
  p_establecimiento text,
  p_punto_emision text,
  p_secuencial text,
  p_tipo_emision text
) RETURNS text AS $$
DECLARE
  v_clave text;
  v_fecha_formatted text;
  v_codigo_numerico text;
  v_digito_verificador int;
BEGIN
  -- Formato: ddmmyyyy
  v_fecha_formatted := to_char(p_fecha, 'DDMMYYYY');
  
  -- Código numérico aleatorio de 8 dígitos
  v_codigo_numerico := lpad(floor(random() * 100000000)::text, 8, '0');
  
  -- Construir clave sin dígito verificador (47 dígitos)
  v_clave := v_fecha_formatted || 
             p_tipo_comprobante || 
             p_ruc || 
             p_ambiente || 
             p_establecimiento || 
             p_punto_emision || 
             lpad(p_secuencial, 9, '0') || 
             v_codigo_numerico || 
             p_tipo_emision;
  
  -- Calcular dígito verificador (módulo 11)
  v_digito_verificador := calculate_modulo11(v_clave);
  
  -- Agregar dígito verificador
  v_clave := v_clave || v_digito_verificador::text;
  
  RETURN v_clave;
END;
$$ LANGUAGE plpgsql;

-- Función auxiliar para calcular módulo 11
CREATE OR REPLACE FUNCTION calculate_modulo11(p_numero text) RETURNS int AS $$
DECLARE
  v_suma int := 0;
  v_factor int := 2;
  v_digito int;
  v_modulo int;
  i int;
BEGIN
  -- Recorrer de derecha a izquierda
  FOR i IN REVERSE length(p_numero)..1 LOOP
    v_digito := substring(p_numero, i, 1)::int;
    v_suma := v_suma + (v_digito * v_factor);
    v_factor := v_factor + 1;
    IF v_factor > 7 THEN
      v_factor := 2;
    END IF;
  END LOOP;
  
  v_modulo := 11 - (v_suma % 11);
  
  IF v_modulo = 11 THEN
    RETURN 0;
  ELSIF v_modulo = 10 THEN
    RETURN 1;
  ELSE
    RETURN v_modulo;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Insertar configuración inicial (deberás actualizarla con tus datos reales)
INSERT INTO sri_configuration (
  ruc,
  razon_social,
  nombre_comercial,
  direccion_matriz,
  obligado_contabilidad,
  ambiente,
  establecimiento,
  punto_emision,
  url_recepcion,
  url_autorizacion
) VALUES (
  '9999999999001',
  'SUPERTIENDA LAS AMERICAS',
  'Las Américas',
  'Dirección Principal',
  true,
  'pruebas',
  '001',
  '001',
  'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline?wsdl',
  'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline?wsdl'
)
ON CONFLICT DO NOTHING;