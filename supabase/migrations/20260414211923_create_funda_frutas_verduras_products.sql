/*
  # Crear productos Funda Frutas y Verduras

  ## Descripción
  Inserta dos productos especiales para las fundas de frutas y verduras:
  - FUNDA FRUTAS Y VERDURAS $1.00
  - FUNDA FRUTAS Y VERDURAS $2.00

  Estos productos:
  - Pertenecen a la categoría "Frutas y Verduras"
  - Tienen supplier = 'FRUTAS Y VERDURAS' para identificarse como parte del módulo F&V
  - No tienen IVA (has_iva = false)
  - Stock inicial alto (9999) ya que son fundas de uso diario
  - Se gestionan desde el módulo de Ingreso Frutas y Verduras
*/

INSERT INTO products (
  name,
  price,
  price_pv_sta,
  price_wholesale,
  price_special,
  stock_exhibition,
  stock_warehouse,
  has_iva,
  supplier,
  category_id,
  active,
  unit_cost,
  updated_at
)
SELECT
  'FUNDA FRUTAS Y VERDURAS $1.00',
  1.00,
  1.00,
  1.00,
  1.00,
  9999,
  0,
  false,
  'FRUTAS Y VERDURAS',
  (SELECT id FROM categories WHERE name = 'Frutas y Verduras' LIMIT 1),
  true,
  0.10,
  now()
WHERE NOT EXISTS (
  SELECT 1 FROM products WHERE name = 'FUNDA FRUTAS Y VERDURAS $1.00'
);

INSERT INTO products (
  name,
  price,
  price_pv_sta,
  price_wholesale,
  price_special,
  stock_exhibition,
  stock_warehouse,
  has_iva,
  supplier,
  category_id,
  active,
  unit_cost,
  updated_at
)
SELECT
  'FUNDA FRUTAS Y VERDURAS $2.00',
  2.00,
  2.00,
  2.00,
  2.00,
  9999,
  0,
  false,
  'FRUTAS Y VERDURAS',
  (SELECT id FROM categories WHERE name = 'Frutas y Verduras' LIMIT 1),
  true,
  0.20,
  now()
WHERE NOT EXISTS (
  SELECT 1 FROM products WHERE name = 'FUNDA FRUTAS Y VERDURAS $2.00'
);
