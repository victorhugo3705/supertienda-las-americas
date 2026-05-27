/*
  # Allow anon to insert into product_store_stock

  The app uses anonymous access throughout. The INSERT policy was missing for anon,
  causing stock edits to silently fail when a store-specific stock row didn't exist yet.
*/

CREATE POLICY "Anon can insert product_store_stock"
  ON product_store_stock
  FOR INSERT
  TO anon
  WITH CHECK (true);
