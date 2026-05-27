/*
  # Add Payment Tracking to Supplier Invoices

  ## Overview
  This migration adds comprehensive payment tracking capabilities to product entries (supplier invoices),
  allowing businesses to manage:
  - Cash vs credit purchases
  - Payment status tracking
  - Check payments with future dates
  - Partial payments
  - Payment history and alerts

  ## Changes

  ### 1. New Columns in `product_entries` table
    - `payment_status` (text): Payment state - 'paid', 'pending', 'partial'
    - `payment_method` (text): How it will be paid - 'cash', 'check', 'transfer', 'credit'
    - `payment_due_date` (date): When payment is due (for credit/checks)
    - `check_number` (text): Check number if applicable
    - `bank_name` (text): Bank name for checks
    - `amount_paid` (numeric): Amount already paid (for partial payments)
    - `payment_notes` (text): Additional payment notes

  ### 2. New Table: `supplier_payments`
    Track individual payments made against supplier invoices
    - `id` (uuid, primary key)
    - `product_entry_id` (uuid, foreign key to product_entries)
    - `payment_date` (date): When the payment was made
    - `amount` (numeric): Amount of this payment
    - `payment_method` (text): cash, check, transfer
    - `check_number` (text): If paid by check
    - `bank_name` (text): Bank name if applicable
    - `notes` (text): Payment notes
    - `created_at` (timestamptz)

  ### 3. Security
    - Enable RLS on `supplier_payments` table
    - Add policies for authenticated and anonymous access to read/write payment records

  ## Notes
  - Default payment_status is 'pending' for new entries
  - Default amount_paid is 0
  - Payment tracking helps with cash flow management
  - Check dates help track when funds will actually leave the business
*/

-- Add payment tracking columns to product_entries
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'payment_status'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN payment_status text DEFAULT 'pending';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'payment_method'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN payment_method text DEFAULT 'cash';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'payment_due_date'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN payment_due_date date;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'check_number'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN check_number text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'bank_name'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN bank_name text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'amount_paid'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN amount_paid numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'product_entries' AND column_name = 'payment_notes'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN payment_notes text;
  END IF;
END $$;

-- Create supplier_payments table for payment history
CREATE TABLE IF NOT EXISTS supplier_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_entry_id uuid REFERENCES product_entries(id) ON DELETE CASCADE NOT NULL,
  payment_date date NOT NULL DEFAULT CURRENT_DATE,
  amount numeric NOT NULL,
  payment_method text NOT NULL DEFAULT 'cash',
  check_number text,
  bank_name text,
  notes text,
  created_at timestamptz DEFAULT now()
);

-- Enable RLS on supplier_payments
ALTER TABLE supplier_payments ENABLE ROW LEVEL SECURITY;

-- Policies for supplier_payments (authenticated users)
CREATE POLICY "Authenticated users can read supplier payments"
  ON supplier_payments
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert supplier payments"
  ON supplier_payments
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update supplier payments"
  ON supplier_payments
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete supplier payments"
  ON supplier_payments
  FOR DELETE
  TO authenticated
  USING (true);

-- Policies for supplier_payments (anonymous users for POS operations)
CREATE POLICY "Anonymous users can read supplier payments"
  ON supplier_payments
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Anonymous users can insert supplier payments"
  ON supplier_payments
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Anonymous users can update supplier payments"
  ON supplier_payments
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anonymous users can delete supplier payments"
  ON supplier_payments
  FOR DELETE
  TO anon
  USING (true);