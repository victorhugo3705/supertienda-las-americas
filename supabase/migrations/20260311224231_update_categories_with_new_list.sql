/*
  # Actualizar categorías del inventario

  1. Cambios en la tabla categories
    - Se eliminan las categorías antiguas
    - Se agregan las nuevas categorías:
      - Productos de Primera Necesidad
      - Productos Fríos
      - Frutas y Verduras
      - Panadería
      - Snacks
      - Confitería
      - Bebidas
      - Bebidas Alcohólicas
      - Higiene Personal
      - Productos de Limpieza
      - Calzado
      - Papelería
      - Juguetería
      - Ferretería
      - Plásticos

  2. Notas importantes
    - Se preservan los productos existentes sin categoría asignada
    - Las categorías se actualizan completamente con la nueva lista
*/

-- Limpiar categorías antiguas (los productos mantendrán category_id como NULL debido a ON DELETE SET NULL)
DELETE FROM categories;

-- Insertar nuevas categorías
INSERT INTO categories (name, description) VALUES
  ('Productos de Primera Necesidad', 'Productos básicos y esenciales para el hogar'),
  ('Productos Fríos', 'Productos refrigerados y congelados'),
  ('Frutas y Verduras', 'Frutas y verduras frescas'),
  ('Panadería', 'Pan, pasteles y productos de panadería'),
  ('Snacks', 'Bocadillos y aperitivos'),
  ('Confitería', 'Dulces, chocolates y caramelos'),
  ('Bebidas', 'Bebidas no alcohólicas'),
  ('Bebidas Alcohólicas', 'Cervezas, vinos y licores'),
  ('Higiene Personal', 'Productos de cuidado personal'),
  ('Productos de Limpieza', 'Artículos de limpieza para el hogar'),
  ('Calzado', 'Zapatos y sandalias'),
  ('Papelería', 'Útiles escolares y de oficina'),
  ('Juguetería', 'Juguetes y entretenimiento'),
  ('Ferretería', 'Herramientas y artículos de ferretería'),
  ('Plásticos', 'Productos plásticos y desechables');