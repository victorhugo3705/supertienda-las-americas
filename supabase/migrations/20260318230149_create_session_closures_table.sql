/*
  # Create Session Closures Table

  1. New Tables
    - `session_closures`
      - `id` (uuid, primary key)
      - `session_id` (uuid, foreign key to work_sessions)
      - `total_sales` (numeric) - Total amount sold during the session
      - `total_cash` (numeric) - Total cash sales
      - `total_card` (numeric) - Total card sales
      - `total_transfer` (numeric) - Total transfer sales
      - `sales_count` (integer) - Number of sales made
      - `cash_in_register` (numeric) - Actual cash counted in register
      - `difference` (numeric) - Difference between expected and actual cash
      - `notes` (text) - Optional notes about the closure
      - `closed_at` (timestamptz) - When the session was closed
      - `created_at` (timestamptz)

  2. Security
    - Enable RLS on `session_closures` table
    - Add policies for authenticated access
*/

CREATE TABLE IF NOT EXISTS session_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES work_sessions(id) ON DELETE CASCADE NOT NULL,
  total_sales numeric DEFAULT 0 NOT NULL,
  total_cash numeric DEFAULT 0 NOT NULL,
  total_card numeric DEFAULT 0 NOT NULL,
  total_transfer numeric DEFAULT 0 NOT NULL,
  sales_count integer DEFAULT 0 NOT NULL,
  cash_in_register numeric DEFAULT 0 NOT NULL,
  difference numeric DEFAULT 0 NOT NULL,
  notes text,
  closed_at timestamptz DEFAULT now() NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL
);

ALTER TABLE session_closures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anonymous to insert session closures"
  ON session_closures
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anonymous to read session closures"
  ON session_closures
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow authenticated to read session closures"
  ON session_closures
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated to insert session closures"
  ON session_closures
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_session_closures_session_id ON session_closures(session_id);
CREATE INDEX IF NOT EXISTS idx_session_closures_closed_at ON session_closures(closed_at);
