/*
  # Add Cost and Profit Calculation Fields

  1. New Columns to `products` table
    - `unit_cost` (numeric) - Costo por unidad (calculado: invoice_value / total_units)
    - `profit_per_unit` (numeric) - Ganancia por unidad (calculado: price - unit_cost)
    - `total_potential_profit` (numeric) - Ganancia total potencial (calculado: profit_per_unit * stock)

  2. Changes
    - Estos campos se calcularán automáticamente en la aplicación cuando se ingrese:
      * invoice_value (valor de la factura)
      * total_units (cantidad de unidades que vienen en la factura)
      * price (precio de venta)
    
  3. Notes
    - Los campos permiten NULL para productos que no tienen información de factura
    - Se agregarán valores por defecto de 0 para evitar errores en cálculos
*/

-- Agregar campos de costo y ganancia a la tabla products
DO $$
BEGIN
  -- unit_cost: Costo por unidad
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'unit_cost'
  ) THEN
    ALTER TABLE products ADD COLUMN unit_cost numeric(10,2) DEFAULT 0;
  END IF;

  -- profit_per_unit: Ganancia por unidad
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'profit_per_unit'
  ) THEN
    ALTER TABLE products ADD COLUMN profit_per_unit numeric(10,2) DEFAULT 0;
  END IF;

  -- total_potential_profit: Ganancia total potencial si se vende todo el stock
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'total_potential_profit'
  ) THEN
    ALTER TABLE products ADD COLUMN total_potential_profit numeric(10,2) DEFAULT 0;
  END IF;
END $$;

-- Crear índice para consultas de ganancias
CREATE INDEX IF NOT EXISTS idx_products_profit ON products(profit_per_unit, total_potential_profit);
