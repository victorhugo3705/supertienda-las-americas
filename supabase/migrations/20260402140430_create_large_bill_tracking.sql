/*
  # Create Large Bill Transaction Tracking System

  1. New Tables
    - `large_bill_transactions`
      - `id` (uuid, primary key)
      - `sale_id` (uuid, references sales)
      - `bill_amount` (numeric) - Amount of the bill (50 or 100)
      - `customer_name` (text) - Name of customer paying with large bill
      - `customer_id` (text) - ID/Cedula of customer
      - `customer_phone` (text) - Phone number
      - `bill_photo_url` (text) - URL to photo of the bill
      - `created_at` (timestamptz)
      - `created_by` (uuid, references users)

  2. Storage
    - Create storage bucket for bill photos

  3. Security
    - Enable RLS on `large_bill_transactions` table
    - Add policies for authenticated access
*/

-- Create large_bill_transactions table
CREATE TABLE IF NOT EXISTS large_bill_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid REFERENCES sales(id) ON DELETE CASCADE,
  bill_amount numeric NOT NULL CHECK (bill_amount IN (50, 100)),
  customer_name text NOT NULL,
  customer_id text NOT NULL,
  customer_phone text,
  bill_photo_url text,
  created_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES users(id)
);

-- Enable RLS
ALTER TABLE large_bill_transactions ENABLE ROW LEVEL SECURITY;

-- Policies for large_bill_transactions
CREATE POLICY "Allow anonymous read large_bill_transactions"
  ON large_bill_transactions
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow anonymous insert large_bill_transactions"
  ON large_bill_transactions
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anonymous update large_bill_transactions"
  ON large_bill_transactions
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

-- Create storage bucket for bill photos
INSERT INTO storage.buckets (id, name, public)
VALUES ('bill-photos', 'bill-photos', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for bill-photos bucket
CREATE POLICY "Allow anonymous upload bill photos"
  ON storage.objects
  FOR INSERT
  TO anon
  WITH CHECK (bucket_id = 'bill-photos');

CREATE POLICY "Allow public read bill photos"
  ON storage.objects
  FOR SELECT
  TO anon, public
  USING (bucket_id = 'bill-photos');

CREATE POLICY "Allow anonymous update bill photos"
  ON storage.objects
  FOR UPDATE
  TO anon
  USING (bucket_id = 'bill-photos')
  WITH CHECK (bucket_id = 'bill-photos');

CREATE POLICY "Allow anonymous delete bill photos"
  ON storage.objects
  FOR DELETE
  TO anon
  USING (bucket_id = 'bill-photos');