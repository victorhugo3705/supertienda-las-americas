/*
  # Sistema de Facturas con Múltiples Productos

  1. Nuevas Tablas
    - `multi_product_invoices`
      - `id` (uuid, primary key)
      - `invoice_number` (text) - Número de factura del proveedor
      - `supplier` (text) - Nombre del proveedor
      - `invoice_date` (date) - Fecha de la factura
      - `total_value` (decimal) - Valor total de la factura
      - `invoice_photo_url` (text) - URL de la foto de la factura
      - `status` (text) - Estado: 'in_progress' o 'completed'
      - `created_at` (timestamptz)
      - `completed_at` (timestamptz)

    - `invoice_product_items`
      - `id` (uuid, primary key)
      - `invoice_id` (uuid, foreign key) - Referencia a multi_product_invoices
      - `product_barcode` (text) - Código de barras del producto
      - `product_name` (text) - Nombre del producto
      - `category_id` (uuid) - Categoría del producto
      - `boxes_or_packs` (integer) - Cantidad de cajas/paquetes
      - `units_per_box` (integer) - Unidades por caja
      - `total_units` (integer) - Total de unidades
      - `unit_cost` (decimal) - Costo unitario
      - `item_total_value` (decimal) - Valor total del item
      - `iva_percentage` (decimal) - Porcentaje de IVA
      - `price_pv` (decimal) - Precio venta público
      - `price_pv_sta` (decimal) - Precio PV STA
      - `price_wholesale` (decimal) - Precio al por mayor
      - `price_special` (decimal) - Precio especial
      - `expiration_date` (date) - Fecha de vencimiento
      - `created_at` (timestamptz)
      - `processed` (boolean) - Si ya fue procesado a productos

  2. Seguridad
    - Habilitar RLS en ambas tablas
    - Políticas para usuarios autenticados y anon para el sistema POS
*/

-- Crear tabla de facturas con múltiples productos
CREATE TABLE IF NOT EXISTS multi_product_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL,
  supplier text NOT NULL,
  invoice_date date DEFAULT CURRENT_DATE,
  total_value decimal(10, 2) DEFAULT 0,
  invoice_photo_url text,
  status text DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  created_at timestamptz DEFAULT now(),
  completed_at timestamptz
);

-- Crear tabla de items individuales de cada factura
CREATE TABLE IF NOT EXISTS invoice_product_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES multi_product_invoices(id) ON DELETE CASCADE,
  product_barcode text NOT NULL,
  product_name text NOT NULL,
  category_id uuid REFERENCES categories(id),
  boxes_or_packs integer NOT NULL DEFAULT 1,
  units_per_box integer NOT NULL DEFAULT 1,
  total_units integer NOT NULL,
  unit_cost decimal(10, 2) NOT NULL,
  item_total_value decimal(10, 2) NOT NULL,
  iva_percentage decimal(5, 2) DEFAULT 0,
  price_pv decimal(10, 2) NOT NULL,
  price_pv_sta decimal(10, 2) DEFAULT 0,
  price_wholesale decimal(10, 2) DEFAULT 0,
  price_special decimal(10, 2) DEFAULT 0,
  expiration_date date,
  created_at timestamptz DEFAULT now(),
  processed boolean DEFAULT false
);

-- Índices para mejorar el rendimiento
CREATE INDEX IF NOT EXISTS idx_multi_invoices_status ON multi_product_invoices(status);
CREATE INDEX IF NOT EXISTS idx_multi_invoices_supplier ON multi_product_invoices(supplier);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_product_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_barcode ON invoice_product_items(product_barcode);
CREATE INDEX IF NOT EXISTS idx_invoice_items_processed ON invoice_product_items(processed);

-- Habilitar RLS
ALTER TABLE multi_product_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_product_items ENABLE ROW LEVEL SECURITY;

-- Políticas para multi_product_invoices
CREATE POLICY "Allow anon to read multi product invoices"
  ON multi_product_invoices FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon to insert multi product invoices"
  ON multi_product_invoices FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon to update multi product invoices"
  ON multi_product_invoices FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow authenticated to read multi product invoices"
  ON multi_product_invoices FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated to insert multi product invoices"
  ON multi_product_invoices FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow authenticated to update multi product invoices"
  ON multi_product_invoices FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Políticas para invoice_product_items
CREATE POLICY "Allow anon to read invoice product items"
  ON invoice_product_items FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anon to insert invoice product items"
  ON invoice_product_items FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon to update invoice product items"
  ON invoice_product_items FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon to delete invoice product items"
  ON invoice_product_items FOR DELETE
  TO anon
  USING (true);

CREATE POLICY "Allow authenticated to read invoice product items"
  ON invoice_product_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated to insert invoice product items"
  ON invoice_product_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow authenticated to update invoice product items"
  ON invoice_product_items FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow authenticated to delete invoice product items"
  ON invoice_product_items FOR DELETE
  TO authenticated
  USING (true);
