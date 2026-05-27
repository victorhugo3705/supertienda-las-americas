/*
  # Sistema de Notas de Crédito

  1. Nuevas Tablas
    - `customer_credit_notes`
      - `id` (uuid, primary key)
      - `credit_note_number` (text) - Número de nota de crédito
      - `original_sale_id` (uuid) - Referencia a la venta original
      - `customer_name` (text) - Nombre del cliente
      - `customer_identification` (text) - Cédula/RUC del cliente
      - `reason` (text) - Motivo: 'return' (devolución) o 'exchange' (cambio)
      - `reason_description` (text) - Descripción detallada del motivo
      - `items` (jsonb) - Productos devueltos/cambiados
      - `total_amount` (decimal) - Monto total de la nota de crédito
      - `status` (text) - Estado: 'pending', 'approved', 'rejected'
      - `exchange_sale_id` (uuid) - ID de la nueva venta (si es cambio)
      - `refund_method` (text) - Método de devolución: 'cash', 'credit'
      - `created_by` (uuid) - Usuario que creó la nota
      - `approved_by` (uuid) - Usuario que aprobó
      - `created_at` (timestamptz)
      - `approved_at` (timestamptz)
      - `notes` (text) - Observaciones adicionales

    - `supplier_credit_notes`
      - `id` (uuid, primary key)
      - `credit_note_number` (text) - Número de nota de crédito
      - `product_entry_id` (uuid) - Referencia al ingreso de productos
      - `supplier_name` (text) - Nombre del proveedor
      - `reason` (text) - Motivo: 'return' (devolución), 'partial_delivery' (entrega parcial), 'damaged' (dañado)
      - `reason_description` (text) - Descripción detallada
      - `items` (jsonb) - Productos devueltos
      - `total_amount` (decimal) - Monto total de la nota de crédito
      - `status` (text) - Estado: 'pending', 'approved', 'completed'
      - `refund_received` (boolean) - Si ya se recibió el reembolso
      - `refund_date` (date) - Fecha del reembolso
      - `created_by` (uuid) - Quién creó la nota
      - `created_at` (timestamptz)
      - `notes` (text) - Observaciones

  2. Seguridad
    - Habilitar RLS en ambas tablas
    - Políticas para autenticados y anónimos (usuarios del sistema)
*/

-- Tabla de Notas de Crédito de Clientes (Devoluciones y Cambios)
CREATE TABLE IF NOT EXISTS customer_credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  original_sale_id uuid REFERENCES sales(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_identification text,
  reason text NOT NULL CHECK (reason IN ('return', 'exchange')),
  reason_description text,
  items jsonb NOT NULL DEFAULT '[]',
  total_amount decimal(10,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  exchange_sale_id uuid REFERENCES sales(id) ON DELETE SET NULL,
  refund_method text CHECK (refund_method IN ('cash', 'credit')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  approved_at timestamptz,
  notes text
);

-- Tabla de Notas de Crédito de Proveedores
CREATE TABLE IF NOT EXISTS supplier_credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number text NOT NULL UNIQUE,
  product_entry_id uuid REFERENCES product_entries(id) ON DELETE SET NULL,
  supplier_name text NOT NULL,
  reason text NOT NULL CHECK (reason IN ('return', 'partial_delivery', 'damaged', 'other')),
  reason_description text,
  items jsonb NOT NULL DEFAULT '[]',
  total_amount decimal(10,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'completed')),
  refund_received boolean DEFAULT false,
  refund_date date,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  notes text
);

-- Índices para mejorar rendimiento
CREATE INDEX IF NOT EXISTS idx_customer_credit_notes_sale ON customer_credit_notes(original_sale_id);
CREATE INDEX IF NOT EXISTS idx_customer_credit_notes_status ON customer_credit_notes(status);
CREATE INDEX IF NOT EXISTS idx_customer_credit_notes_created_at ON customer_credit_notes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_credit_notes_entry ON supplier_credit_notes(product_entry_id);
CREATE INDEX IF NOT EXISTS idx_supplier_credit_notes_status ON supplier_credit_notes(status);
CREATE INDEX IF NOT EXISTS idx_supplier_credit_notes_created_at ON supplier_credit_notes(created_at DESC);

-- Habilitar RLS
ALTER TABLE customer_credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_credit_notes ENABLE ROW LEVEL SECURITY;

-- Políticas para customer_credit_notes
CREATE POLICY "Allow authenticated users to view customer credit notes"
  ON customer_credit_notes FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow anon users to view customer credit notes"
  ON customer_credit_notes FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow authenticated users to create customer credit notes"
  ON customer_credit_notes FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow anon users to create customer credit notes"
  ON customer_credit_notes FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow authenticated users to update customer credit notes"
  ON customer_credit_notes FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon users to update customer credit notes"
  ON customer_credit_notes FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

-- Políticas para supplier_credit_notes
CREATE POLICY "Allow authenticated users to view supplier credit notes"
  ON supplier_credit_notes FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow anon users to view supplier credit notes"
  ON supplier_credit_notes FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow authenticated users to create supplier credit notes"
  ON supplier_credit_notes FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow anon users to create supplier credit notes"
  ON supplier_credit_notes FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow authenticated users to update supplier credit notes"
  ON supplier_credit_notes FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow anon users to update supplier credit notes"
  ON supplier_credit_notes FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);