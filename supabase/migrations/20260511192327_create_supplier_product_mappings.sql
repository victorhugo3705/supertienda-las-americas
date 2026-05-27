/*
  # Create supplier_product_mappings table

  ## Purpose
  Stores the learned association between a supplier's product description
  (as it appears on their invoices/XML) and the corresponding product in
  our inventory. This allows the system to auto-match products on future
  invoices from the same supplier.

  ## New Tables
  - `supplier_product_mappings`
    - `id` (uuid, primary key)
    - `supplier_id` (uuid, FK to suppliers) - which supplier
    - `supplier_description` (text) - exact description from supplier invoice/XML
    - `product_id` (uuid, FK to products) - our inventory product
    - `product_name` (text) - denormalized name for quick display
    - `created_at` (timestamptz)
    - `updated_at` (timestamptz)
    - Unique constraint on (supplier_id, supplier_description) so each
      supplier+description pair has exactly one mapping

  ## Security
  - RLS enabled
  - Anon can read, insert, update (same pattern as other tables in this app)
*/

CREATE TABLE IF NOT EXISTS supplier_product_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid REFERENCES suppliers(id) ON DELETE CASCADE,
  supplier_description text NOT NULL,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (supplier_id, supplier_description)
);

ALTER TABLE supplier_product_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can read supplier_product_mappings"
  ON supplier_product_mappings FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "anon can insert supplier_product_mappings"
  ON supplier_product_mappings FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "anon can update supplier_product_mappings"
  ON supplier_product_mappings FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_supplier_product_mappings_supplier_id
  ON supplier_product_mappings(supplier_id);

CREATE INDEX IF NOT EXISTS idx_supplier_product_mappings_description
  ON supplier_product_mappings(supplier_id, supplier_description);
