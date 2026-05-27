/*
  # Create Payment Proofs Storage

  1. New Storage
    - Create `payment-proofs` bucket for storing payment proof images
    
  2. Security
    - Allow authenticated users to upload payment proofs
    - Allow authenticated users to view payment proofs
    - Files are organized by date and sale ID
*/

-- Create the payment-proofs bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('payment-proofs', 'payment-proofs', false)
ON CONFLICT (id) DO NOTHING;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Allow authenticated users to upload payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated users to view payment proofs" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated users to delete payment proofs" ON storage.objects;

-- Allow authenticated users to upload payment proofs
CREATE POLICY "Allow authenticated users to upload payment proofs"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'payment-proofs');

-- Allow authenticated users to view payment proofs
CREATE POLICY "Allow authenticated users to view payment proofs"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'payment-proofs');

-- Allow authenticated users to delete payment proofs (for corrections)
CREATE POLICY "Allow authenticated users to delete payment proofs"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'payment-proofs');
