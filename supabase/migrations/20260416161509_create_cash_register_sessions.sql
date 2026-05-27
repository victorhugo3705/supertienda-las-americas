/*
  # Create Cash Register Sessions Table

  ## Summary
  This migration creates a table to track cash register open/close sessions with full
  denomination breakdown (coins and bills).

  ## New Tables

  ### `cash_register_sessions`
  Stores each cash register opening and closing with denomination counts and totals.

  Columns:
  - `id` - Primary key
  - `session_id` - Reference to work_sessions (nullable, can exist independently)
  - `employee_name` - Name of employee who opened/closed the register
  - `type` - Either 'apertura' (opening) or 'cierre' (closing)
  - `opened_at` - When the register was opened
  - `closed_at` - When the register was closed (null if still open)

  ### Denomination Columns (count of each coin/bill)
  Coins:
  - `coins_1c` - $0.01 centavo coins
  - `coins_5c` - $0.05 centavos coins
  - `coins_10c` - $0.10 centavos coins
  - `coins_25c` - $0.25 centavos coins
  - `coins_50c` - $0.50 centavos coins
  - `coins_1d` - $1.00 dollar coins

  Bills:
  - `bills_1` - $1 bills
  - `bills_5` - $5 bills
  - `bills_10` - $10 bills
  - `bills_20` - $20 bills

  ### Totals
  - `total_coins` - Total value from coins
  - `total_bills` - Total value from bills
  - `total_amount` - Grand total (coins + bills)

  ### For closing sessions
  - `total_sales` - Total sales during session
  - `total_cash_sales` - Cash sales during session
  - `total_card_sales` - Card sales during session
  - `total_transfer_sales` - Transfer sales during session
  - `sales_count` - Number of sales
  - `opening_amount` - Amount at opening (for comparison)
  - `expected_amount` - Expected cash (opening + cash sales)
  - `difference` - Difference between counted and expected
  - `notes` - Optional notes

  ## Security
  - RLS enabled
  - Anonymous and authenticated users can insert and read
*/

CREATE TABLE IF NOT EXISTS cash_register_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES work_sessions(id) ON DELETE SET NULL,
  employee_name text NOT NULL DEFAULT '',
  type text NOT NULL CHECK (type IN ('apertura', 'cierre')),
  opened_at timestamptz DEFAULT now(),
  closed_at timestamptz,

  -- Coin denominations (count)
  coins_1c integer NOT NULL DEFAULT 0,
  coins_5c integer NOT NULL DEFAULT 0,
  coins_10c integer NOT NULL DEFAULT 0,
  coins_25c integer NOT NULL DEFAULT 0,
  coins_50c integer NOT NULL DEFAULT 0,
  coins_1d integer NOT NULL DEFAULT 0,

  -- Bill denominations (count)
  bills_1 integer NOT NULL DEFAULT 0,
  bills_5 integer NOT NULL DEFAULT 0,
  bills_10 integer NOT NULL DEFAULT 0,
  bills_20 integer NOT NULL DEFAULT 0,

  -- Calculated totals
  total_coins numeric(10,2) NOT NULL DEFAULT 0,
  total_bills numeric(10,2) NOT NULL DEFAULT 0,
  total_amount numeric(10,2) NOT NULL DEFAULT 0,

  -- For closing entries
  total_sales numeric(10,2),
  total_cash_sales numeric(10,2),
  total_card_sales numeric(10,2),
  total_transfer_sales numeric(10,2),
  sales_count integer,
  opening_amount numeric(10,2),
  expected_amount numeric(10,2),
  difference numeric(10,2),
  notes text,

  created_at timestamptz DEFAULT now()
);

ALTER TABLE cash_register_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read cash register sessions"
  ON cash_register_sessions FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Anyone can insert cash register sessions"
  ON cash_register_sessions FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_type ON cash_register_sessions(type);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_opened_at ON cash_register_sessions(opened_at);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_session_id ON cash_register_sessions(session_id);
