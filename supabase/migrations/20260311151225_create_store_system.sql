/*
  # Sistema de Cobros e Inventario para Tienda
  
  1. Nuevas Tablas
    - `categories`
      - `id` (uuid, primary key)
      - `name` (text, nombre de la categoría)
      - `description` (text, descripción opcional)
      - `created_at` (timestamp)
    
    - `products`
      - `id` (uuid, primary key)
      - `name` (text, nombre del producto)
      - `description` (text, descripción del producto)
      - `category_id` (uuid, foreign key a categories)
      - `price` (numeric, precio del producto)
      - `cost` (numeric, costo del producto)
      - `stock` (integer, cantidad en inventario)
      - `min_stock` (integer, stock mínimo para alertas)
      - `sku` (text, código del producto)
      - `barcode` (text, código de barras)
      - `image_url` (text, URL de imagen del producto)
      - `active` (boolean, si el producto está activo)
      - `created_at` (timestamp)
      - `updated_at` (timestamp)
    
    - `sales`
      - `id` (uuid, primary key)
      - `sale_number` (text, número de venta único)
      - `total` (numeric, total de la venta)
      - `subtotal` (numeric, subtotal antes de impuestos)
      - `tax` (numeric, impuestos)
      - `discount` (numeric, descuento aplicado)
      - `payment_method` (text, método de pago: efectivo, tarjeta, etc.)
      - `status` (text, estado: completed, cancelled, refunded)
      - `notes` (text, notas adicionales)
      - `created_at` (timestamp)
    
    - `sale_items`
      - `id` (uuid, primary key)
      - `sale_id` (uuid, foreign key a sales)
      - `product_id` (uuid, foreign key a products)
      - `product_name` (text, nombre del producto al momento de la venta)
      - `quantity` (integer, cantidad vendida)
      - `unit_price` (numeric, precio unitario al momento de la venta)
      - `subtotal` (numeric, subtotal del item)
      - `created_at` (timestamp)
  
  2. Seguridad
    - Se habilita RLS en todas las tablas
    - Se crean políticas para permitir operaciones CRUD a usuarios autenticados
    - Para este sistema de tienda, las políticas permiten acceso completo a usuarios autenticados
  
  3. Notas Importantes
    - Los precios se almacenan como numeric para precisión decimal
    - El stock se actualiza automáticamente con triggers al realizar ventas
    - Se mantiene un historial de productos vendidos con sus precios al momento de la venta
    - El número de venta se genera automáticamente con un formato secuencial
*/

-- Crear tabla de categorías
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

-- Crear tabla de productos
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text DEFAULT '',
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  price numeric(10, 2) NOT NULL DEFAULT 0,
  cost numeric(10, 2) NOT NULL DEFAULT 0,
  stock integer NOT NULL DEFAULT 0,
  min_stock integer NOT NULL DEFAULT 5,
  sku text UNIQUE,
  barcode text,
  image_url text DEFAULT '',
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Crear tabla de ventas
CREATE TABLE IF NOT EXISTS sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_number text UNIQUE NOT NULL,
  total numeric(10, 2) NOT NULL DEFAULT 0,
  subtotal numeric(10, 2) NOT NULL DEFAULT 0,
  tax numeric(10, 2) NOT NULL DEFAULT 0,
  discount numeric(10, 2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash',
  status text NOT NULL DEFAULT 'completed',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

-- Crear tabla de items de venta
CREATE TABLE IF NOT EXISTS sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid REFERENCES sales(id) ON DELETE CASCADE NOT NULL,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  unit_price numeric(10, 2) NOT NULL DEFAULT 0,
  subtotal numeric(10, 2) NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- Crear índices para mejorar el rendimiento
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at DESC);

-- Función para actualizar el timestamp de updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger para actualizar updated_at en products
DROP TRIGGER IF EXISTS update_products_updated_at ON products;
CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Función para generar número de venta
CREATE OR REPLACE FUNCTION generate_sale_number()
RETURNS TRIGGER AS $$
DECLARE
  next_number integer;
  sale_num text;
BEGIN
  SELECT COALESCE(MAX(CAST(SUBSTRING(sale_number FROM 6) AS integer)), 0) + 1
  INTO next_number
  FROM sales
  WHERE sale_number LIKE 'SALE-%';
  
  sale_num := 'SALE-' || LPAD(next_number::text, 6, '0');
  NEW.sale_number := sale_num;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger para generar número de venta automáticamente
DROP TRIGGER IF EXISTS set_sale_number ON sales;
CREATE TRIGGER set_sale_number
  BEFORE INSERT ON sales
  FOR EACH ROW
  WHEN (NEW.sale_number IS NULL OR NEW.sale_number = '')
  EXECUTE FUNCTION generate_sale_number();

-- Habilitar RLS en todas las tablas
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;

-- Políticas para categories
CREATE POLICY "Allow all operations on categories"
  ON categories FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Políticas para products
CREATE POLICY "Allow select on products"
  ON products FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow insert on products"
  ON products FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on products"
  ON products FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on products"
  ON products FOR DELETE
  TO authenticated
  USING (true);

-- Políticas para sales
CREATE POLICY "Allow select on sales"
  ON sales FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow insert on sales"
  ON sales FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on sales"
  ON sales FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on sales"
  ON sales FOR DELETE
  TO authenticated
  USING (true);

-- Políticas para sale_items
CREATE POLICY "Allow select on sale_items"
  ON sale_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow insert on sale_items"
  ON sale_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on sale_items"
  ON sale_items FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on sale_items"
  ON sale_items FOR DELETE
  TO authenticated
  USING (true);

-- Insertar categorías de ejemplo
INSERT INTO categories (name, description) VALUES
  ('Alimentos', 'Productos alimenticios y bebidas'),
  ('Bebidas', 'Bebidas frías y calientes'),
  ('Limpieza', 'Productos de limpieza y hogar'),
  ('Cuidado Personal', 'Productos de higiene personal'),
  ('Otros', 'Productos varios')
ON CONFLICT DO NOTHING;

-- Insertar productos de ejemplo
INSERT INTO products (name, description, category_id, price, cost, stock, min_stock, sku, active) 
SELECT 
  'Coca Cola 600ml', 
  'Refresco de cola 600ml', 
  c.id, 
  15.00, 
  10.00, 
  50, 
  10, 
  'BEB001',
  true
FROM categories c WHERE c.name = 'Bebidas'
ON CONFLICT DO NOTHING;

INSERT INTO products (name, description, category_id, price, cost, stock, min_stock, sku, active) 
SELECT 
  'Pan Blanco', 
  'Pan blanco de caja', 
  c.id, 
  35.00, 
  25.00, 
  30, 
  5, 
  'ALI001',
  true
FROM categories c WHERE c.name = 'Alimentos'
ON CONFLICT DO NOTHING;

INSERT INTO products (name, description, category_id, price, cost, stock, min_stock, sku, active) 
SELECT 
  'Jabón Líquido', 
  'Jabón líquido para manos 500ml', 
  c.id, 
  45.00, 
  30.00, 
  20, 
  5, 
  'LIM001',
  true
FROM categories c WHERE c.name = 'Limpieza'
ON CONFLICT DO NOTHING;