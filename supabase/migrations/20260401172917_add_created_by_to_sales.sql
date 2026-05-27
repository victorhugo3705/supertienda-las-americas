/*
  # Agregar campo created_by a la tabla sales

  1. Cambios
    - Agregar columna `created_by` (UUID) a la tabla `sales`
    - Esta columna registrará qué usuario/empleado realizó la venta
    - Relación con la tabla `users`
    
  2. Notas
    - La columna permite NULL para ventas históricas sin usuario registrado
    - Se agrega índice para mejorar el rendimiento en consultas por usuario
*/

-- Agregar columna created_by a la tabla sales
ALTER TABLE sales 
ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id);

-- Crear índice para mejorar rendimiento
CREATE INDEX IF NOT EXISTS idx_sales_created_by ON sales(created_by);