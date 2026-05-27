/*
  # Create Expenses and Profits Tracking System

  1. New Tables
    - `expenses`
      - `id` (uuid, primary key)
      - `expense_number` (text, unique, número de egreso)
      - `category` (text, categoría del gasto: compras, servicios, sueldos, impuestos, otros)
      - `description` (text, descripción del gasto)
      - `amount` (numeric, monto del gasto)
      - `date` (date, fecha del gasto)
      - `payment_method` (text, método de pago)
      - `invoice_number` (text, número de factura/comprobante)
      - `supplier` (text, proveedor)
      - `notes` (text, notas adicionales)
      - `created_at` (timestamp)

  2. Security
    - Enable RLS on `expenses` table
    - Allow anonymous users to manage expenses (for development)
    - Add policies for authenticated users

  3. Functions
    - Function to generate expense number automatically
    - Trigger to set expense number on insert
*/

-- Create expenses table
CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_number text UNIQUE NOT NULL,
  category text NOT NULL DEFAULT 'otros',
  description text NOT NULL,
  amount numeric(10, 2) NOT NULL DEFAULT 0,
  date date NOT NULL DEFAULT CURRENT_DATE,
  payment_method text NOT NULL DEFAULT 'cash',
  invoice_number text,
  supplier text,
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

-- Function to generate expense number
CREATE OR REPLACE FUNCTION generate_expense_number()
RETURNS TRIGGER AS $$
DECLARE
  next_number integer;
  expense_num text;
BEGIN
  SELECT COALESCE(MAX(CAST(SUBSTRING(expense_number FROM 4) AS integer)), 0) + 1
  INTO next_number
  FROM expenses
  WHERE expense_number LIKE 'EGR-%';
  
  expense_num := 'EGR-' || LPAD(next_number::text, 6, '0');
  NEW.expense_number := expense_num;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to generate expense number automatically
DROP TRIGGER IF EXISTS set_expense_number ON expenses;
CREATE TRIGGER set_expense_number
  BEFORE INSERT ON expenses
  FOR EACH ROW
  WHEN (NEW.expense_number IS NULL OR NEW.expense_number = '')
  EXECUTE FUNCTION generate_expense_number();

-- Enable RLS
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

-- Create policies for expenses
CREATE POLICY "Allow select on expenses"
  ON expenses FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow insert on expenses"
  ON expenses FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Allow update on expenses"
  ON expenses FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete on expenses"
  ON expenses FOR DELETE
  TO anon, authenticated
  USING (true);

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category);
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON expenses(created_at DESC);
