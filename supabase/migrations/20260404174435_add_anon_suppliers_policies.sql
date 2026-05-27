/*
  # Add Anonymous User Policies for Suppliers

  1. Changes
    - Add INSERT policy for anonymous users on suppliers table
    - Add UPDATE policy for anonymous users on suppliers table
    - Add DELETE policy for anonymous users on suppliers table

  2. Security
    - Allow anonymous users to manage suppliers (needed for the application to work)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'suppliers' 
    AND policyname = 'Anonymous users can insert suppliers'
  ) THEN
    CREATE POLICY "Anonymous users can insert suppliers"
      ON suppliers FOR INSERT
      TO anon
      WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'suppliers' 
    AND policyname = 'Anonymous users can update suppliers'
  ) THEN
    CREATE POLICY "Anonymous users can update suppliers"
      ON suppliers FOR UPDATE
      TO anon
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'suppliers' 
    AND policyname = 'Anonymous users can delete suppliers'
  ) THEN
    CREATE POLICY "Anonymous users can delete suppliers"
      ON suppliers FOR DELETE
      TO anon
      USING (true);
  END IF;
END $$;
