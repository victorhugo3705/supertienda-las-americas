/*
  # Crear tabla product_store_stock (stock independiente por tienda)

  ## Descripción
  Permite que cada tienda tenga su propio nivel de stock para cada producto,
  manteniendo el catálogo de productos compartido. Así al crear o editar un
  producto, los cambios aplican a ambas tiendas, pero el stock se gestiona
  de forma independiente.

  ## Tablas nuevas
  - `product_store_stock`: Stock de cada producto en cada tienda
    - `product_id`: FK a products
    - `store_id`: FK a stores
    - `stock_exhibition`: Unidades en exhibición/mostrador
    - `stock_warehouse`: Unidades en bodega
    - `min_stock`: Stock mínimo para alertas de reabastecimiento
    - `updated_at`: Última actualización

  ## Migración de datos
  Se copian los stocks actuales de la tabla products hacia la tienda "principal".
  La sucursal inicia con stock 0 en todos los productos.

  ## Notas importantes
  - Las columnas stock_exhibition/stock_warehouse en products se mantienen
    por compatibilidad con el código existente durante la transición
  - La restricción UNIQUE(product_id, store_id) garantiza un registro por producto/tienda
*/

CREATE TABLE IF NOT EXISTS product_store_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  stock_exhibition numeric NOT NULL DEFAULT 0,
  stock_warehouse numeric NOT NULL DEFAULT 0,
  min_stock integer NOT NULL DEFAULT 5,
  updated_at timestamptz DEFAULT now(),
  UNIQUE(product_id, store_id)
);

CREATE INDEX IF NOT EXISTS idx_pss_product ON product_store_stock(product_id);
CREATE INDEX IF NOT EXISTS idx_pss_store ON product_store_stock(store_id);

ALTER TABLE product_store_stock ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read product_store_stock"
  ON product_store_stock FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Authenticated can insert product_store_stock"
  ON product_store_stock FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated can update product_store_stock"
  ON product_store_stock FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anon can update product_store_stock"
  ON product_store_stock FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

-- Migrar datos existentes de products hacia la tienda principal
INSERT INTO product_store_stock (product_id, store_id, stock_exhibition, stock_warehouse, min_stock)
SELECT
  p.id,
  s.id,
  COALESCE(p.stock_exhibition, 0),
  COALESCE(p.stock_warehouse, 0),
  COALESCE(p.min_stock, 5)
FROM products p
CROSS JOIN stores s
WHERE s.code = 'principal'
ON CONFLICT (product_id, store_id) DO NOTHING;

-- Crear filas vacías para la sucursal (stock 0 inicial)
INSERT INTO product_store_stock (product_id, store_id, stock_exhibition, stock_warehouse, min_stock)
SELECT
  p.id,
  s.id,
  0,
  0,
  COALESCE(p.min_stock, 5)
FROM products p
CROSS JOIN stores s
WHERE s.code = 'sucursal'
ON CONFLICT (product_id, store_id) DO NOTHING;
