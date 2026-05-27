/*
  # Arreglar Políticas de system_settings

  1. Cambios
    - Permitir lectura a todos (anónimos incluidos)
    - Permitir actualización a todos (anónimos incluidos) temporalmente para pruebas
    - En producción, esto debe restringirse solo a administradores autenticados

  2. Seguridad
    - DROP de políticas existentes
    - Crear nuevas políticas más permisivas para permitir actualizaciones
*/

-- Eliminar políticas existentes
DROP POLICY IF EXISTS "Anyone can read system settings" ON system_settings;
DROP POLICY IF EXISTS "Authenticated users can update system settings" ON system_settings;

-- Permitir lectura a todos
CREATE POLICY "Anyone can read system settings"
  ON system_settings
  FOR SELECT
  USING (true);

-- Permitir actualización a todos (temporal)
CREATE POLICY "Anyone can update system settings"
  ON system_settings
  FOR UPDATE
  USING (true)
  WITH CHECK (true);
