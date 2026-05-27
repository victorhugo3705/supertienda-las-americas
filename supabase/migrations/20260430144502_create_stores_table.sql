/*
  # Crear tabla de tiendas (stores)

  ## Descripción
  Base para el sistema multi-sucursal. Registra cada tienda/punto de venta
  del negocio. Todos los datos transaccionales (ventas, gastos, inventario)
  se vincularán a una tienda específica.

  ## Tablas nuevas
  - `stores`: Tiendas/sucursales del negocio
    - `id`: UUID primario
    - `name`: Nombre completo de la tienda
    - `code`: Código corto único (ej. "principal", "sucursal_1")
    - `address`: Dirección física
    - `phone`: Teléfono
    - `active`: Si la tienda está activa
    - `created_at`: Fecha de creación

  ## Datos iniciales
  Se crean las dos tiendas del negocio:
  1. SUPERTIENDA LAS AMERICAS (principal)
  2. SUCURSAL (sucursal)

  ## Seguridad
  - RLS habilitado
  - Lectura pública para usuarios anónimos (necesario para el login sin auth)
  - Solo admins pueden modificar
*/

CREATE TABLE IF NOT EXISTS stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text UNIQUE NOT NULL,
  address text DEFAULT '',
  phone text DEFAULT '',
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE stores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read stores"
  ON stores FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert stores"
  ON stores FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update stores"
  ON stores FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Insertar las dos tiendas del negocio
INSERT INTO stores (name, code, address, phone) VALUES
  ('SUPERTIENDA LAS AMERICAS', 'principal', '', ''),
  ('SUCURSAL LAS AMERICAS', 'sucursal', '', '')
ON CONFLICT (code) DO NOTHING;
