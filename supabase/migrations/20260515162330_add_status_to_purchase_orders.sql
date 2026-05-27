/*
  # Agregar status y supplier_name a purchase_orders

  ## Cambios
  - Nueva columna `status` en `purchase_orders`: 'pending' | 'received'
    - Default 'pending' — todos los pedidos nuevos quedan en espera
    - Al marcar "Pedido llegó" se cambia a 'received'
  - Nueva columna `received_at` para registrar cuándo llegó el pedido
  - Nueva columna `supplier_name` en `purchase_orders` para mostrar el proveedor en el header
    sin necesidad de entrar al detalle

  ## Notas
  - Los pedidos existentes quedan como 'pending' (no se pierden)
  - La UI filtrará por status='pending' por defecto y permitirá ver recibidos
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchase_orders' AND column_name = 'status'
  ) THEN
    ALTER TABLE purchase_orders ADD COLUMN status text NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'received'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchase_orders' AND column_name = 'received_at'
  ) THEN
    ALTER TABLE purchase_orders ADD COLUMN received_at timestamptz;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'purchase_orders' AND column_name = 'supplier_name'
  ) THEN
    ALTER TABLE purchase_orders ADD COLUMN supplier_name text DEFAULT '';
  END IF;
END $$;
