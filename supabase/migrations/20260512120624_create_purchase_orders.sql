/*
  # Crear sistema de pedidos (purchase_orders)

  ## Descripción
  Permite al usuario marcar productos que necesita pedir mientras revisa el
  Control de Stock. Los pedidos se agrupan por fecha y proveedor.

  ## Tablas nuevas

  ### purchase_orders
  - Cabecera de un pedido: fecha, notas opcionales
  - `id` uuid PK
  - `order_date` date — fecha del pedido
  - `notes` text — notas libres
  - `created_at` timestamptz

  ### purchase_order_items
  - Líneas del pedido: un producto, cantidad a pedir, proveedor
  - `id` uuid PK
  - `order_id` uuid FK → purchase_orders
  - `product_id` uuid FK → products (nullable, por si el producto se elimina)
  - `product_name` text — nombre copiado al momento del pedido
  - `supplier` text — nombre del proveedor copiado
  - `supplier_id` uuid — id del proveedor copiado
  - `qty_to_order` numeric — cantidad a pedir
  - `unit_cost` numeric — costo al momento del pedido
  - `created_at` timestamptz

  ## Seguridad
  RLS habilitado. Acceso anon (igual que el resto del sistema).
*/

CREATE TABLE IF NOT EXISTS purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can select purchase_orders"
  ON purchase_orders FOR SELECT TO anon USING (true);

CREATE POLICY "anon can insert purchase_orders"
  ON purchase_orders FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can update purchase_orders"
  ON purchase_orders FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete purchase_orders"
  ON purchase_orders FOR DELETE TO anon USING (true);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL DEFAULT '',
  supplier text NOT NULL DEFAULT '',
  supplier_id uuid,
  qty_to_order numeric NOT NULL DEFAULT 1,
  unit_cost numeric NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can select purchase_order_items"
  ON purchase_order_items FOR SELECT TO anon USING (true);

CREATE POLICY "anon can insert purchase_order_items"
  ON purchase_order_items FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can update purchase_order_items"
  ON purchase_order_items FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete purchase_order_items"
  ON purchase_order_items FOR DELETE TO anon USING (true);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_date ON purchase_orders(order_date DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_order_id ON purchase_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_supplier ON purchase_order_items(supplier);
