/*
  # Unificar contraseñas de inventario

  1. Cambios
    - Agregar columna `inventory_password` para una sola contraseña de inventario
    - Migrar contraseñas existentes (usar exhibition_password como base)
    - Eliminar columnas `exhibition_password` y `warehouse_password`

  2. Notas
    - Los empleados ahora usarán una sola contraseña para acceder a todo el inventario
    - Se mantiene compatibilidad con datos existentes
*/

-- Agregar nueva columna para contraseña unificada de inventario
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS inventory_password text;

-- Migrar contraseñas existentes (usar exhibition_password como base)
UPDATE users 
SET inventory_password = COALESCE(exhibition_password, warehouse_password)
WHERE inventory_password IS NULL;

-- Eliminar columnas antiguas
ALTER TABLE users 
DROP COLUMN IF EXISTS exhibition_password,
DROP COLUMN IF EXISTS warehouse_password;