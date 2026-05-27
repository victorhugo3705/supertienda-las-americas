/*
  # Permitir lectura de categorías para usuarios anónimos

  1. Cambios en seguridad
    - Se agrega política para permitir que usuarios anónimos (anon) puedan leer categorías
    - Esto es necesario para que el módulo de inventario pueda mostrar las categorías
    - Las categorías son datos de catálogo que no contienen información sensible
  
  2. Notas importantes
    - Solo se permite SELECT (lectura)
    - INSERT, UPDATE y DELETE permanecen restringidos
*/

-- Permitir a usuarios anónimos leer las categorías
CREATE POLICY "Allow anonymous users to read categories"
  ON categories
  FOR SELECT
  TO anon
  USING (true);