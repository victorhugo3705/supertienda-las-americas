/*
  # Add Payment and Change Fields to Sales Table

  1. Changes
    - Add `amount_received` field to track the money received from customer
    - Add `change_given` field to track the change given to customer
    - These fields will be used to show payment details on receipts/invoices

  2. Notes
    - Fields are optional (nullable) for backwards compatibility
    - Default values are not set to maintain data integrity
*/

-- Add amount_received and change_given columns to sales table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'amount_received'
  ) THEN
    ALTER TABLE sales ADD COLUMN amount_received numeric(10,2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales' AND column_name = 'change_given'
  ) THEN
    ALTER TABLE sales ADD COLUMN change_given numeric(10,2);
  END IF;
END $$;
