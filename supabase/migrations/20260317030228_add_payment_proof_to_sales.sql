/*
  # Add Payment Proof to Sales

  1. Changes
    - Add `payment_proof_url` column to `sales` table to store the URL of the uploaded payment proof
    - This is used for transfer and QR payments where proof of payment is required
  
  2. Security
    - No changes to RLS policies needed as they already allow authenticated users to manage sales
*/

-- Add payment_proof_url column to sales table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'payment_proof_url'
  ) THEN
    ALTER TABLE sales ADD COLUMN payment_proof_url text;
  END IF;
END $$;
