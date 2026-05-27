/*
  # Create Suppliers Management System

  1. New Tables
    - `suppliers`
      - `id` (uuid, primary key)
      - `name` (text, supplier/business name)
      - `ruc` (text, unique, RUC number for identification)
      - `phone` (text, contact phone)
      - `email` (text, contact email)
      - `address` (text, physical address)
      - `notes` (text, additional notes)
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)

  2. Changes
    - Add `supplier_id` to `product_entries` table to link entries with suppliers

  3. Security
    - Enable RLS on `suppliers` table
    - Add policies for authenticated and anonymous users to view suppliers
    - Add policies for authenticated users to manage suppliers
*/

CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  ruc text UNIQUE NOT NULL,
  phone text,
  email text,
  address text,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view suppliers"
  ON suppliers FOR SELECT
  TO authenticated, anon
  USING (true);

CREATE POLICY "Authenticated users can insert suppliers"
  ON suppliers FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update suppliers"
  ON suppliers FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete suppliers"
  ON suppliers FOR DELETE
  TO authenticated
  USING (true);

CREATE POLICY "Anonymous users can insert suppliers"
  ON suppliers FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Anonymous users can update suppliers"
  ON suppliers FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anonymous users can delete suppliers"
  ON suppliers FOR DELETE
  TO anon
  USING (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'supplier_id'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL;
  END IF;
END $$;