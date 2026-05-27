/*
  # Add price_box to product_entries

  Adds the price_box column to product_entries so that the box/pack price
  entered in invoice editing is persisted per entry and reloaded correctly.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'price_box'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN price_box numeric(10,2) DEFAULT 0;
  END IF;
END $$;
