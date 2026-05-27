/*
  # Configurar productos de Frutas y Verduras sin IVA

  1. Cambios
    - Actualizar todos los productos de la categoría "Frutas y Verduras" para que tengan has_iva = false
    - Esto asegura que las frutas y verduras no graven IVA del 15%

  2. Notas
    - Las frutas y verduras están exentas de IVA según la normativa tributaria
    - Esta migración corrige cualquier producto que pudiera tener has_iva = true por error
*/

-- Actualizar productos de Frutas y Verduras para que NO tengan IVA
UPDATE products
SET has_iva = false
WHERE category_id IN (
  SELECT id FROM categories WHERE name ILIKE '%frutas%verduras%' OR name ILIKE '%verduras%frutas%'
);