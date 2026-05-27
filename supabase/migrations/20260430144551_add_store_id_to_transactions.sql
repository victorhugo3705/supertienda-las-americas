/*
  # Agregar store_id a tablas transaccionales

  ## Descripción
  Vincula cada registro transaccional (ventas, gastos, entradas de inventario,
  sesiones de caja, sesiones de trabajo) a una tienda específica. Esto permite
  filtrar y reportar datos por tienda de forma independiente.

  ## Cambios por tabla
  - `sales`: + store_id → permite ver ventas por tienda
  - `expenses`: + store_id → gastos por tienda
  - `product_entries`: + store_id → ingresos de mercadería por tienda
  - `cash_register_sessions`: + store_id → cajas por tienda
  - `work_sessions`: + store_id → empleados asignados por tienda

  ## Retrocompatibilidad
  Todos los registros existentes se asignan automáticamente a la tienda
  "principal". Así el sistema sigue funcionando sin cambios en el código
  mientras se implementa la Fase 2.

  ## Índices
  Se crean índices en store_id para performance en queries filtradas por tienda.
*/

-- Agregar store_id a sales
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE sales ADD COLUMN store_id uuid REFERENCES stores(id);
  END IF;
END $$;

-- Agregar store_id a expenses
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE expenses ADD COLUMN store_id uuid REFERENCES stores(id);
  END IF;
END $$;

-- Agregar store_id a product_entries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN store_id uuid REFERENCES stores(id);
  END IF;
END $$;

-- Agregar store_id a cash_register_sessions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'cash_register_sessions' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE cash_register_sessions ADD COLUMN store_id uuid REFERENCES stores(id);
  END IF;
END $$;

-- Agregar store_id a work_sessions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'work_sessions' AND column_name = 'store_id'
  ) THEN
    ALTER TABLE work_sessions ADD COLUMN store_id uuid REFERENCES stores(id);
  END IF;
END $$;

-- Backfill: asignar todos los registros existentes a la tienda principal
UPDATE sales
SET store_id = (SELECT id FROM stores WHERE code = 'principal' LIMIT 1)
WHERE store_id IS NULL;

UPDATE expenses
SET store_id = (SELECT id FROM stores WHERE code = 'principal' LIMIT 1)
WHERE store_id IS NULL;

UPDATE product_entries
SET store_id = (SELECT id FROM stores WHERE code = 'principal' LIMIT 1)
WHERE store_id IS NULL;

UPDATE cash_register_sessions
SET store_id = (SELECT id FROM stores WHERE code = 'principal' LIMIT 1)
WHERE store_id IS NULL;

UPDATE work_sessions
SET store_id = (SELECT id FROM stores WHERE code = 'principal' LIMIT 1)
WHERE store_id IS NULL;

-- Índices para performance
CREATE INDEX IF NOT EXISTS idx_sales_store_id ON sales(store_id);
CREATE INDEX IF NOT EXISTS idx_expenses_store_id ON expenses(store_id);
CREATE INDEX IF NOT EXISTS idx_product_entries_store_id ON product_entries(store_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_store_id ON cash_register_sessions(store_id);
CREATE INDEX IF NOT EXISTS idx_work_sessions_store_id ON work_sessions(store_id);
