/*
  # Agregar Credenciales por Módulo

  1. Cambios en Tablas
    - Agregar columnas para credenciales específicas por módulo en `users`:
      - `pos_password` (text, nullable)
      - `exhibition_password` (text, nullable)
      - `warehouse_password` (text, nullable)
    
    - Eliminar columna `password_hash` (reemplazada por credenciales específicas)
    - Mantener `role` solo para distinguir administradores

  2. Notas
    - Los empleados pueden tener diferentes contraseñas para cada módulo
    - Si una contraseña es NULL, el empleado no tiene acceso a ese módulo
    - Los administradores usan `pos_password` para autenticación
*/

-- Agregar nuevas columnas para contraseñas por módulo
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'pos_password'
  ) THEN
    ALTER TABLE users ADD COLUMN pos_password text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'exhibition_password'
  ) THEN
    ALTER TABLE users ADD COLUMN exhibition_password text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'warehouse_password'
  ) THEN
    ALTER TABLE users ADD COLUMN warehouse_password text;
  END IF;
END $$;

-- Migrar contraseña existente a pos_password para el admin
UPDATE users 
SET pos_password = password_hash 
WHERE pos_password IS NULL AND password_hash IS NOT NULL;

-- Eliminar columna password_hash (ahora usamos contraseñas específicas por módulo)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'password_hash'
  ) THEN
    ALTER TABLE users DROP COLUMN password_hash;
  END IF;
END $$;