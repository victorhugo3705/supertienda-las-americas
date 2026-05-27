/*
  # Crear sistema de transferencias de inventario entre tiendas

  ## Descripción
  Permite registrar y confirmar el movimiento de productos entre tiendas
  (Principal ↔ Sucursal). Cada transferencia calcula automáticamente el
  capital en costo y la ganancia potencial enviada.

  ## Tablas nuevas

  ### stock_transfers
  Cabecera de la transferencia:
  - `transfer_number`: Número autoincremental (TRF-000001)
  - `from_store_id / to_store_id`: Tiendas origen y destino
  - `status`: pending → confirmed / cancelled
  - `total_capital_cost`: Suma de (qty × costo_unitario) de todos los items
  - `total_potential_gain`: Suma de (qty × ganancia_por_unidad) de todos los items
  - `notes`: Observaciones

  ### stock_transfer_items
  Líneas de cada transferencia:
  - `product_id / product_name`: Producto transferido
  - `quantity`: Cantidad de unidades
  - `unit_cost`: Costo unitario al momento del envío
  - `unit_price`: Precio de venta al momento del envío
  - `profit_per_unit`: Ganancia por unidad (price - cost)
  - `from_stock_type`: Bodega o exhibición de origen
  - `to_stock_type`: Bodega o exhibición de destino

  ## Seguridad
  - RLS habilitado en ambas tablas
  - Acceso para usuarios autenticados y anónimos (sistema usa anon key)
*/

CREATE TABLE IF NOT EXISTS stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number text NOT NULL DEFAULT '',
  from_store_id uuid NOT NULL REFERENCES stores(id),
  to_store_id uuid NOT NULL REFERENCES stores(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  notes text DEFAULT '',
  total_capital_cost numeric(12,2) NOT NULL DEFAULT 0,
  total_potential_gain numeric(12,2) NOT NULL DEFAULT 0,
  total_items integer NOT NULL DEFAULT 0,
  total_units numeric NOT NULL DEFAULT 0,
  created_by text DEFAULT '',
  confirmed_by text DEFAULT '',
  confirmed_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id),
  product_name text NOT NULL DEFAULT '',
  quantity numeric NOT NULL DEFAULT 0,
  unit_cost numeric NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  profit_per_unit numeric NOT NULL DEFAULT 0,
  capital_cost numeric NOT NULL DEFAULT 0,
  potential_gain numeric NOT NULL DEFAULT 0,
  from_stock_type text NOT NULL DEFAULT 'warehouse' CHECK (from_stock_type IN ('exhibition', 'warehouse')),
  to_stock_type text NOT NULL DEFAULT 'warehouse' CHECK (to_stock_type IN ('exhibition', 'warehouse')),
  created_at timestamptz DEFAULT now()
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_transfers_from_store ON stock_transfers(from_store_id);
CREATE INDEX IF NOT EXISTS idx_transfers_to_store ON stock_transfers(to_store_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON stock_transfers(status);
CREATE INDEX IF NOT EXISTS idx_transfer_items_transfer ON stock_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_transfer_items_product ON stock_transfer_items(product_id);

-- RLS
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfer_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read stock_transfers"
  ON stock_transfers FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Anyone can insert stock_transfers"
  ON stock_transfers FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Anyone can update stock_transfers"
  ON stock_transfers FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can read stock_transfer_items"
  ON stock_transfer_items FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Anyone can insert stock_transfer_items"
  ON stock_transfer_items FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Anyone can update stock_transfer_items"
  ON stock_transfer_items FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Función para generar número de transferencia secuencial
CREATE OR REPLACE FUNCTION generate_transfer_number()
RETURNS TRIGGER AS $$
DECLARE
  next_num integer;
BEGIN
  SELECT COALESCE(
    MAX(CAST(NULLIF(REGEXP_REPLACE(transfer_number, '[^0-9]', '', 'g'), '') AS integer)),
    0
  ) + 1
  INTO next_num
  FROM stock_transfers
  WHERE transfer_number LIKE 'TRF-%';

  NEW.transfer_number := 'TRF-' || LPAD(next_num::text, 6, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_transfer_number ON stock_transfers;
CREATE TRIGGER set_transfer_number
  BEFORE INSERT ON stock_transfers
  FOR EACH ROW
  WHEN (NEW.transfer_number = '' OR NEW.transfer_number IS NULL)
  EXECUTE FUNCTION generate_transfer_number();

-- Función RPC para confirmar transferencia de forma atómica
CREATE OR REPLACE FUNCTION confirm_stock_transfer(p_transfer_id uuid, p_confirmed_by text)
RETURNS json AS $$
DECLARE
  v_transfer stock_transfers%ROWTYPE;
  v_item stock_transfer_items%ROWTYPE;
  v_from_stock numeric;
BEGIN
  -- Verificar que la transferencia existe y está pendiente
  SELECT * INTO v_transfer FROM stock_transfers WHERE id = p_transfer_id;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Transferencia no encontrada');
  END IF;
  IF v_transfer.status != 'pending' THEN
    RETURN json_build_object('success', false, 'error', 'La transferencia ya fue procesada');
  END IF;

  -- Procesar cada item
  FOR v_item IN SELECT * FROM stock_transfer_items WHERE transfer_id = p_transfer_id LOOP
    -- Verificar stock disponible en origen
    IF v_item.from_stock_type = 'warehouse' THEN
      SELECT stock_warehouse INTO v_from_stock
      FROM product_store_stock
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en bodega para: ' || v_item.product_name);
      END IF;

      -- Reducir en origen
      UPDATE product_store_stock
      SET stock_warehouse = stock_warehouse - v_item.quantity, updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

    ELSE
      SELECT stock_exhibition INTO v_from_stock
      FROM product_store_stock
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en exhibición para: ' || v_item.product_name);
      END IF;

      UPDATE product_store_stock
      SET stock_exhibition = stock_exhibition - v_item.quantity, updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;
    END IF;

    -- Aumentar en destino
    IF v_item.to_stock_type = 'warehouse' THEN
      INSERT INTO product_store_stock (product_id, store_id, stock_warehouse, stock_exhibition, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_warehouse = product_store_stock.stock_warehouse + v_item.quantity, updated_at = now();
    ELSE
      INSERT INTO product_store_stock (product_id, store_id, stock_exhibition, stock_warehouse, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_exhibition = product_store_stock.stock_exhibition + v_item.quantity, updated_at = now();
    END IF;
  END LOOP;

  -- Marcar transferencia como confirmada
  UPDATE stock_transfers
  SET status = 'confirmed', confirmed_by = p_confirmed_by, confirmed_at = now()
  WHERE id = p_transfer_id;

  RETURN json_build_object('success', true, 'transfer_number', v_transfer.transfer_number);
END;
$$ LANGUAGE plpgsql;
