/*
  # Create SRI Imported Invoices System

  1. New Tables
    - `sri_imported_invoices`: Stores invoices imported from SRI XML files
      - Supplier info: RUC, razon social, nombre comercial
      - Invoice info: numero, clave acceso, fecha emision
      - Buyer info: RUC comprador, razon social
      - Totals: subtotales, IVA, valor total, descuento
      - Files: xml_url, pdf_url
      - Status: payment_status

    - `sri_invoice_items`: Line items for each imported invoice
      - Linked to sri_imported_invoices
      - Contains product details: codigo, descripcion, cantidad, precios, IVA

  2. Security
    - RLS enabled on both tables
    - Anon users can read and insert (matching existing pattern for this app)
*/

CREATE TABLE IF NOT EXISTS sri_imported_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ruc_emisor text NOT NULL,
  razon_social_emisor text NOT NULL DEFAULT '',
  nombre_comercial_emisor text DEFAULT '',
  numero_factura text NOT NULL,
  clave_acceso text DEFAULT '',
  fecha_emision date NOT NULL,
  ruc_comprador text DEFAULT '',
  razon_social_comprador text DEFAULT '',
  subtotal_sin_impuestos numeric(12,4) DEFAULT 0,
  subtotal_iva0 numeric(12,4) DEFAULT 0,
  subtotal_iva12 numeric(12,4) DEFAULT 0,
  subtotal_iva15 numeric(12,4) DEFAULT 0,
  total_descuento numeric(12,4) DEFAULT 0,
  iva_valor_total numeric(12,4) DEFAULT 0,
  valor_total numeric(12,4) DEFAULT 0,
  forma_pago text DEFAULT '',
  xml_url text DEFAULT NULL,
  pdf_url text DEFAULT NULL,
  payment_status text DEFAULT 'pending',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sri_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES sri_imported_invoices(id) ON DELETE CASCADE,
  codigo_principal text DEFAULT '',
  codigo_auxiliar text DEFAULT '',
  descripcion text NOT NULL DEFAULT '',
  cantidad numeric(14,6) DEFAULT 0,
  precio_unitario numeric(14,6) DEFAULT 0,
  descuento numeric(12,4) DEFAULT 0,
  precio_total numeric(12,4) DEFAULT 0,
  iva_porcentaje numeric(6,2) DEFAULT 0,
  iva_valor numeric(12,4) DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sri_invoices_ruc_emisor ON sri_imported_invoices(ruc_emisor);
CREATE INDEX IF NOT EXISTS idx_sri_invoices_fecha ON sri_imported_invoices(fecha_emision);
CREATE INDEX IF NOT EXISTS idx_sri_invoice_items_invoice_id ON sri_invoice_items(invoice_id);

ALTER TABLE sri_imported_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sri_invoice_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon select sri_imported_invoices"
  ON sri_imported_invoices FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert sri_imported_invoices"
  ON sri_imported_invoices FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon update sri_imported_invoices"
  ON sri_imported_invoices FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon delete sri_imported_invoices"
  ON sri_imported_invoices FOR DELETE
  TO anon
  USING (true);

CREATE POLICY "Allow anon select sri_invoice_items"
  ON sri_invoice_items FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon insert sri_invoice_items"
  ON sri_invoice_items FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon update sri_invoice_items"
  ON sri_invoice_items FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon delete sri_invoice_items"
  ON sri_invoice_items FOR DELETE
  TO anon
  USING (true);
