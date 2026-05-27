/*
  # Agregar campos de cliente a la tabla sales

  ## Descripción
  Agrega columnas para almacenar información del cliente en cada venta:
  - customer_name: nombre o razón social del cliente
  - customer_identification: número de cédula o RUC
  - customer_type: tipo de cliente ('consumidor_final', 'con_factura', 'ticket')

  Esto permite buscar ventas por nombre, cédula/RUC del cliente,
  y mostrar en el historial si fue consumidor final, con factura o solo ticket.

  ## Cambios
  - Tabla `sales`: agregar customer_name, customer_identification, customer_type
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'customer_name'
  ) THEN
    ALTER TABLE sales ADD COLUMN customer_name text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'customer_identification'
  ) THEN
    ALTER TABLE sales ADD COLUMN customer_identification text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'customer_type'
  ) THEN
    ALTER TABLE sales ADD COLUMN customer_type text DEFAULT 'ticket';
  END IF;
END $$;
