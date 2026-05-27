/*
  # Add register_number to cash_register_sessions

  1. Changes
    - Adds `register_number` integer column to `cash_register_sessions`
    - Default value 1 for backward compatibility
    - Represents which cash register (caja 1, 2, or 3) the session belongs to

  2. Index
    - Adds index on register_number for faster filtering by register
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'cash_register_sessions' AND column_name = 'register_number'
  ) THEN
    ALTER TABLE cash_register_sessions ADD COLUMN register_number integer NOT NULL DEFAULT 1;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_register_number
  ON cash_register_sessions (register_number);
