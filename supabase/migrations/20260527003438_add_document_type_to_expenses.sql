/*
  # Add document_type to expenses

  Stores the SRI document type code for each expense/purchase:
  - '01' = Factura
  - '02' = Nota de Venta / Liquidación de Compra
  - '04' = Nota de Crédito

  This is imported from Microsam CSV column "TComp." and used in ATS XML generation.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'document_type'
  ) THEN
    ALTER TABLE expenses ADD COLUMN document_type text DEFAULT '01';
  END IF;
END $$;