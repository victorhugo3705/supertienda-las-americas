/*
  # Add auth_number and subtotal to expenses

  Adds:
  - `auth_number` (text): SRI authorization number for nota de venta
  - `subtotal` (numeric): subtotal before IVA
  - `iva_amount` (numeric): IVA amount
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'auth_number') THEN
    ALTER TABLE expenses ADD COLUMN auth_number text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'subtotal') THEN
    ALTER TABLE expenses ADD COLUMN subtotal numeric DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'expenses' AND column_name = 'iva_amount') THEN
    ALTER TABLE expenses ADD COLUMN iva_amount numeric DEFAULT 0;
  END IF;
END $$;
