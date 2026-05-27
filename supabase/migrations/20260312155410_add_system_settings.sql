/*
  # Agregar Configuración del Sistema

  1. Nueva Tabla
    - `system_settings`
      - `id` (uuid, primary key)
      - `expiration_warning_days` (integer) - Días de anticipación para alertar productos por caducar
      - `tax_rate` (numeric) - Tasa de IVA (ejemplo: 16 para 16%)
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
  
  2. Seguridad
    - Habilitar RLS en la tabla `system_settings`
    - Permitir lectura a usuarios autenticados y anónimos
    - Permitir actualización solo a usuarios autenticados (administradores)
  
  3. Datos Iniciales
    - Insertar configuración por defecto: 7 días de anticipación y 16% de IVA
*/

-- Crear tabla de configuración del sistema
CREATE TABLE IF NOT EXISTS system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expiration_warning_days integer DEFAULT 7 NOT NULL,
  tax_rate numeric(5,2) DEFAULT 16.00 NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Habilitar RLS
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;

-- Políticas: Todos pueden leer
CREATE POLICY "Anyone can read system settings"
  ON system_settings
  FOR SELECT
  USING (true);

-- Políticas: Solo autenticados pueden actualizar (en el futuro se puede restringir más)
CREATE POLICY "Authenticated users can update system settings"
  ON system_settings
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Insertar configuración por defecto si no existe
INSERT INTO system_settings (expiration_warning_days, tax_rate)
SELECT 7, 16.00
WHERE NOT EXISTS (SELECT 1 FROM system_settings LIMIT 1);
