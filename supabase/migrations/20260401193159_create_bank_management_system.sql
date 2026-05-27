/*
  # Create Bank Management System

  1. New Tables
    - banks: Almacena información de cuentas bancarias
      - id (uuid, primary key)
      - name (text) - Nombre del banco
      - account_number (text) - Número de cuenta
      - account_type (text) - Tipo de cuenta
      - initial_balance (numeric) - Balance inicial
      - current_balance (numeric) - Balance actual
      - active (boolean) - Estado de la cuenta
      - notes (text) - Notas adicionales
      - created_at, updated_at (timestamps)

    - bank_transactions: Registra depósitos y retiros
      - id (uuid, primary key)
      - bank_id (uuid, foreign key)
      - transaction_type (text) - deposit o withdrawal
      - amount (numeric) - Monto
      - description (text)
      - reference_number (text)
      - transaction_date (date)
      - balance_before, balance_after (numeric)
      - user_id, user_name
      - created_at (timestamp)

  2. Security
    - Enable RLS on both tables
    - Policies for authenticated and anonymous users
*/

CREATE TABLE IF NOT EXISTS banks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  account_number text,
  account_type text DEFAULT 'Corriente',
  initial_balance numeric DEFAULT 0,
  current_balance numeric DEFAULT 0,
  active boolean DEFAULT true,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id uuid NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  transaction_type text NOT NULL CHECK (transaction_type IN ('deposit', 'withdrawal')),
  amount numeric NOT NULL CHECK (amount > 0),
  description text,
  reference_number text,
  transaction_date date DEFAULT CURRENT_DATE,
  balance_before numeric DEFAULT 0,
  balance_after numeric DEFAULT 0,
  user_id uuid,
  user_name text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_transactions_bank_id ON bank_transactions(bank_id);
CREATE INDEX IF NOT EXISTS idx_bank_transactions_date ON bank_transactions(transaction_date);

ALTER TABLE banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read banks"
  ON banks FOR SELECT
  USING (true);

CREATE POLICY "Anyone can insert banks"
  ON banks FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update banks"
  ON banks FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can delete banks"
  ON banks FOR DELETE
  USING (true);

CREATE POLICY "Anyone can read bank transactions"
  ON bank_transactions FOR SELECT
  USING (true);

CREATE POLICY "Anyone can insert bank transactions"
  ON bank_transactions FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update bank transactions"
  ON bank_transactions FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can delete bank transactions"
  ON bank_transactions FOR DELETE
  USING (true);