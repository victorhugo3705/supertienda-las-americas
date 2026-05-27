/*
  # Tablas para Tarjetas/Recargas y Retiros de Caja

  1. Nuevas tablas
    - `card_recharge_sales`: registro de ventas de tarjetas y recargas (NO suma a ventas normales)
      - id, type ('tarjeta'|'recarga'), value, notes, store_id, created_by, created_at
    - `cashbox_withdrawals`: registro de retiros de caja para pagos varios
      - id, amount, reason, store_id, created_by, created_at

  2. Seguridad
    - RLS habilitado en ambas tablas
    - Políticas para usuarios anónimos (el sistema usa anon key)
*/

CREATE TABLE IF NOT EXISTS card_recharge_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('tarjeta', 'recarga')),
  value numeric(10,2) NOT NULL DEFAULT 0,
  notes text DEFAULT '',
  store_id uuid REFERENCES stores(id) ON DELETE SET NULL,
  created_by text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE card_recharge_sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can insert card_recharge_sales"
  ON card_recharge_sales FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can select card_recharge_sales"
  ON card_recharge_sales FOR SELECT TO anon USING (true);

CREATE POLICY "anon can update card_recharge_sales"
  ON card_recharge_sales FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete card_recharge_sales"
  ON card_recharge_sales FOR DELETE TO anon USING (true);


CREATE TABLE IF NOT EXISTS cashbox_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  amount numeric(10,2) NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  store_id uuid REFERENCES stores(id) ON DELETE SET NULL,
  created_by text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE cashbox_withdrawals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can insert cashbox_withdrawals"
  ON cashbox_withdrawals FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "anon can select cashbox_withdrawals"
  ON cashbox_withdrawals FOR SELECT TO anon USING (true);

CREATE POLICY "anon can update cashbox_withdrawals"
  ON cashbox_withdrawals FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "anon can delete cashbox_withdrawals"
  ON cashbox_withdrawals FOR DELETE TO anon USING (true);
