/*
  # Fix RLS policies for products table to allow anonymous access

  1. Changes
    - Drop existing restrictive policies on products table
    - Create new policies that allow anonymous (anon) access
    - This is necessary because the app uses custom session-based auth, not Supabase Auth

  2. Security
    - Policies now allow 'anon' role to perform all operations on products
    - The app handles authorization through custom work_sessions table
*/

-- Drop existing policies
DROP POLICY IF EXISTS "Allow select on products" ON products;
DROP POLICY IF EXISTS "Allow insert on products" ON products;
DROP POLICY IF EXISTS "Allow update on products" ON products;
DROP POLICY IF EXISTS "Allow delete on products" ON products;

-- Create new policies for anonymous access
CREATE POLICY "Products are viewable by anon"
  ON products FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Products can be inserted by anon"
  ON products FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Products can be updated by anon"
  ON products FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Products can be deleted by anon"
  ON products FOR DELETE
  TO anon, authenticated
  USING (true);