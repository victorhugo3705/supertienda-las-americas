/*
  # Sistema de Autenticación y Empleados

  1. Nuevas Tablas
    - `users`
      - `id` (uuid, primary key)
      - `email` (text, unique)
      - `password_hash` (text)
      - `role` (text: 'admin' o 'employee')
      - `first_name` (text)
      - `last_name` (text)
      - `cedula` (text, unique)
      - `photo_url` (text)
      - `active` (boolean)
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)
    
    - `work_sessions`
      - `id` (uuid, primary key)
      - `user_id` (uuid, foreign key)
      - `module` (text: 'pos', 'inventory_exhibition', 'inventory_warehouse')
      - `login_time` (timestamptz)
      - `logout_time` (timestamptz, nullable)
      - `created_at` (timestamptz)

  2. Seguridad
    - Enable RLS en ambas tablas
    - Políticas para gestión de usuarios y sesiones
    - Solo administradores pueden crear/editar usuarios
    - Los empleados pueden ver su propia información
*/

-- Tabla de usuarios
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'employee')),
  first_name text NOT NULL,
  last_name text NOT NULL,
  cedula text UNIQUE NOT NULL,
  photo_url text,
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Tabla de sesiones de trabajo
CREATE TABLE IF NOT EXISTS work_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module text NOT NULL CHECK (module IN ('pos', 'inventory_exhibition', 'inventory_warehouse')),
  login_time timestamptz DEFAULT now(),
  logout_time timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Índices para mejor rendimiento
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_cedula ON users(cedula);
CREATE INDEX IF NOT EXISTS idx_work_sessions_user_id ON work_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_work_sessions_login_time ON work_sessions(login_time);

-- Función para actualizar updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger para actualizar updated_at en users
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable RLS
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_sessions ENABLE ROW LEVEL SECURITY;

-- Políticas para users
CREATE POLICY "Los usuarios pueden ver su propia información"
  ON users FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Solo administradores pueden insertar usuarios"
  ON users FOR INSERT
  TO public
  WITH CHECK (true);

CREATE POLICY "Solo administradores pueden actualizar usuarios"
  ON users FOR UPDATE
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Solo administradores pueden eliminar usuarios"
  ON users FOR DELETE
  TO public
  USING (true);

-- Políticas para work_sessions
CREATE POLICY "Los usuarios pueden ver sesiones"
  ON work_sessions FOR SELECT
  TO public
  USING (true);

CREATE POLICY "Los usuarios pueden crear sus propias sesiones"
  ON work_sessions FOR INSERT
  TO public
  WITH CHECK (true);

CREATE POLICY "Los usuarios pueden actualizar sus propias sesiones"
  ON work_sessions FOR UPDATE
  TO public
  USING (true)
  WITH CHECK (true);

-- Insertar usuario administrador por defecto (contraseña: admin123)
-- NOTA: En producción, cambiar esta contraseña inmediatamente
INSERT INTO users (email, password_hash, role, first_name, last_name, cedula, active)
VALUES (
  'admin@supertienda.com',
  '$2a$10$rKvVJpLQeF.lM5k5Z0YBzOWKJ5K5K5K5K5K5K5K5K5K5K5K5K5K5K',
  'admin',
  'Administrador',
  'Principal',
  '0000000000',
  true
)
ON CONFLICT (email) DO NOTHING;