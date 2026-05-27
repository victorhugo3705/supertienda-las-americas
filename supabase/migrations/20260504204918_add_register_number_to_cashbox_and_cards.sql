/*
  # Add register_number to cashbox_withdrawals and card_recharge_sales

  Adds a register_number column to both tables so every withdrawal,
  card sale and recharge records which POS register it was created from.

  1. Modified Tables
    - `cashbox_withdrawals` - new `register_number` integer column (0 = unknown/admin)
    - `card_recharge_sales` - new `register_number` integer column (0 = unknown/admin)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'cashbox_withdrawals' AND column_name = 'register_number'
  ) THEN
    ALTER TABLE cashbox_withdrawals ADD COLUMN register_number integer DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'card_recharge_sales' AND column_name = 'register_number'
  ) THEN
    ALTER TABLE card_recharge_sales ADD COLUMN register_number integer DEFAULT 0;
  END IF;
END $$;
