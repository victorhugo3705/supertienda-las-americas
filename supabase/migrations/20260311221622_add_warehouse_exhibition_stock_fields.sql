/*
  # Agregar campos de stock para bodega y exhibición

  1. Cambios en la tabla products
    - Renombrar campo `stock` a `stock_exhibition` (inventario de exhibición)
    - Agregar campo `stock_warehouse` (inventario de bodega)
    - El stock total será la suma de ambos campos

  2. Migración de datos
    - Mover el stock actual al campo `stock_exhibition`
    - Inicializar `stock_warehouse` en 0

  3. Notas importantes
    - Esta migración preserva todos los datos existentes
    - Se actualiza el trigger y las funciones relacionadas si es necesario
*/

-- Agregar el nuevo campo stock_warehouse
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock_warehouse'
  ) THEN
    ALTER TABLE products ADD COLUMN stock_warehouse integer NOT NULL DEFAULT 0;
  END IF;
END $$;

-- Renombrar stock a stock_exhibition
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock_exhibition'
  ) THEN
    ALTER TABLE products RENAME COLUMN stock TO stock_exhibition;
  END IF;
END $$;

-- Si ya existe stock_exhibition pero stock también existe, migrar los datos
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock_exhibition'
  ) THEN
    -- Esto significa que la columna no fue renombrada, probablemente porque stock_exhibition ya existía
    -- En este caso, sumamos ambos valores
    UPDATE products SET stock_exhibition = stock_exhibition + stock;
    ALTER TABLE products DROP COLUMN stock;
  END IF;
END $$;

-- Asegurar que stock_exhibition tenga el constraint NOT NULL y DEFAULT
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'stock_exhibition'
  ) THEN
    ALTER TABLE products ALTER COLUMN stock_exhibition SET NOT NULL;
    ALTER TABLE products ALTER COLUMN stock_exhibition SET DEFAULT 0;
  END IF;
END $$;