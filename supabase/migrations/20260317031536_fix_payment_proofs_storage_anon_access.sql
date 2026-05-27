/*
  # Fix Payment Proofs Storage for Anonymous Access

  1. Changes
    - Update storage policies to allow anonymous users to upload payment proofs
    - Update storage policies to allow anonymous users to view payment proofs
    - This allows the POS system to work without authentication

  2. Security Notes
    - In production, you should implement proper authentication
    - This is a temporary solution for development/testing
*/

-- Drop existing policies
DROP POLICY IF EXISTS "Allow authenticated users to upload payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated users to view payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated users to delete payment proofs" ON storage.objects;

-- Allow anon and authenticated users to upload payment proofs
CREATE POLICY "Allow anon upload payment proofs"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'payment-proofs');

-- Allow anon and authenticated users to view payment proofs
CREATE POLICY "Allow anon view payment proofs"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'payment-proofs');

-- Allow anon and authenticated users to delete payment proofs (for corrections)
CREATE POLICY "Allow anon delete payment proofs"
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (bucket_id = 'payment-proofs');

-- Make payment-proofs bucket public so images can be viewed
UPDATE storage.buckets
SET public = true
WHERE id = 'payment-proofs';
