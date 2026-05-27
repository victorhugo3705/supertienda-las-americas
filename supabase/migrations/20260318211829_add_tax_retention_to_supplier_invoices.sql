/*
  # Agregar campo de retención fiscal a facturas de proveedores

  1. Cambios
    - Agregar columna `tax_retention_done` a tabla `product_entries`
      - Campo booleano para indicar si ya se hizo la retención del SRI
      - Por defecto `false` (sin retención)
    - Agregar columna `tax_retention_date` para registrar cuándo se hizo
    - Agregar columna `tax_retention_notes` para notas del contador

  2. Propósito
    - Permitir marcar qué facturas ya tienen retención procesada
    - Facilitar al contador identificar facturas pendientes de retención
    - Mantener registro de cuándo se procesó cada retención
*/

-- Agregar campos de retención fiscal
ALTER TABLE product_entries 
ADD COLUMN IF NOT EXISTS tax_retention_done boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS tax_retention_date timestamptz,
ADD COLUMN IF NOT EXISTS tax_retention_notes text;