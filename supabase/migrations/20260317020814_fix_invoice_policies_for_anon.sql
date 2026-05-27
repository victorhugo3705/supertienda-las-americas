/*
  # Fix Invoice and Customer Policies for Anonymous Access

  1. Changes
    - Update RLS policies for `customers` table to allow anonymous users
    - Update RLS policies for `invoices` table to allow anonymous users
    - Update RLS policies for `invoice_items` table to allow anonymous users
    - This allows the POS system to create invoices without authentication

  2. Security Notes
    - In production, you should implement proper authentication
    - This is a temporary solution for development/testing
*/

-- Drop existing policies for customers
DROP POLICY IF EXISTS "Authenticated users can read customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can insert customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can update customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can delete customers" ON customers;

-- Create new policies for customers that allow anon access
CREATE POLICY "Allow select on customers"
  ON customers FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on customers"
  ON customers FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on customers"
  ON customers FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on customers"
  ON customers FOR DELETE
  TO anon, authenticated
  USING (true);

-- Drop existing policies for invoices
DROP POLICY IF EXISTS "Authenticated users can read invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated users can insert invoices" ON invoices;
DROP POLICY IF EXISTS "Authenticated users can update invoices" ON invoices;

-- Create new policies for invoices that allow anon access
CREATE POLICY "Allow select on invoices"
  ON invoices FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on invoices"
  ON invoices FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on invoices"
  ON invoices FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on invoices"
  ON invoices FOR DELETE
  TO anon, authenticated
  USING (true);

-- Drop existing policies for invoice_items
DROP POLICY IF EXISTS "Authenticated users can read invoice items" ON invoice_items;
DROP POLICY IF EXISTS "Authenticated users can insert invoice items" ON invoice_items;

-- Create new policies for invoice_items that allow anon access
CREATE POLICY "Allow select on invoice_items"
  ON invoice_items FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on invoice_items"
  ON invoice_items FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on invoice_items"
  ON invoice_items FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on invoice_items"
  ON invoice_items FOR DELETE
  TO anon, authenticated
  USING (true);
