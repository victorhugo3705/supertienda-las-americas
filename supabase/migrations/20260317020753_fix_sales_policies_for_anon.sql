/*
  # Fix Sales and Sale Items Policies for Anonymous Access

  1. Changes
    - Update RLS policies for `sales` table to allow anonymous users
    - Update RLS policies for `sale_items` table to allow anonymous users
    - This allows the POS system to work without authentication

  2. Security Notes
    - In production, you should implement proper authentication
    - This is a temporary solution for development/testing
*/

-- Drop existing policies for sales
DROP POLICY IF EXISTS "Allow select on sales" ON sales;
DROP POLICY IF EXISTS "Allow insert on sales" ON sales;
DROP POLICY IF EXISTS "Allow update on sales" ON sales;
DROP POLICY IF EXISTS "Allow delete on sales" ON sales;

-- Create new policies for sales that allow anon access
CREATE POLICY "Allow select on sales"
  ON sales FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on sales"
  ON sales FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on sales"
  ON sales FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on sales"
  ON sales FOR DELETE
  TO anon, authenticated
  USING (true);

-- Drop existing policies for sale_items
DROP POLICY IF EXISTS "Allow select on sale_items" ON sale_items;
DROP POLICY IF EXISTS "Allow insert on sale_items" ON sale_items;
DROP POLICY IF EXISTS "Allow update on sale_items" ON sale_items;
DROP POLICY IF EXISTS "Allow delete on sale_items" ON sale_items;

-- Create new policies for sale_items that allow anon access
CREATE POLICY "Allow select on sale_items"
  ON sale_items FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on sale_items"
  ON sale_items FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on sale_items"
  ON sale_items FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on sale_items"
  ON sale_items FOR DELETE
  TO anon, authenticated
  USING (true);
