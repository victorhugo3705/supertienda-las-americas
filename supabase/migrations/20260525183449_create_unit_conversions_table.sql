/*
  # Create unit_conversions table

  ## Summary
  Tracks when a bulk unit (e.g. 1 quintal = 100 lbs sack) is "opened" and converted
  into individual smaller units (e.g. lbs). This allows selling some sacks whole and 
  opening others to sell by the pound.

  ## New Tables
  - `unit_conversions`
    - `id` (uuid, PK)
    - `conversion_date` (date) - when the conversion happened
    - `source_product_id` (uuid FK products) - the bulk product (e.g. ARROCILLO QQ 100 lbrs)
    - `source_product_name` (text) - denormalized name for history display
    - `source_qty` (numeric) - how many bulk units were opened (e.g. 3 quintales)
    - `target_product_id` (uuid FK products) - the individual unit product (e.g. ARROCILLO LBR)
    - `target_product_name` (text) - denormalized name
    - `target_qty` (numeric) - total individual units added (e.g. 300 lbs)
    - `units_per_source` (numeric) - conversion ratio (e.g. 100 lbs per quintal)
    - `notes` (text) - optional notes
    - `user_name` (text) - who performed the conversion
    - `created_at` (timestamptz)

  ## Security
  - RLS enabled
  - anon can insert and select (matches existing pattern in this system)
*/

CREATE TABLE IF NOT EXISTS unit_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversion_date date NOT NULL DEFAULT CURRENT_DATE,
  source_product_id uuid REFERENCES products(id),
  source_product_name text NOT NULL DEFAULT '',
  source_qty numeric(10,4) NOT NULL DEFAULT 1,
  target_product_id uuid REFERENCES products(id),
  target_product_name text NOT NULL DEFAULT '',
  target_qty numeric(10,4) NOT NULL DEFAULT 1,
  units_per_source numeric(10,4) NOT NULL DEFAULT 1,
  notes text DEFAULT '',
  user_name text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE unit_conversions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon can select unit_conversions"
  ON unit_conversions FOR SELECT TO anon USING (true);

CREATE POLICY "anon can insert unit_conversions"
  ON unit_conversions FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "authenticated can select unit_conversions"
  ON unit_conversions FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated can insert unit_conversions"
  ON unit_conversions FOR INSERT TO authenticated WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_unit_conversions_source ON unit_conversions(source_product_id);
CREATE INDEX IF NOT EXISTS idx_unit_conversions_target ON unit_conversions(target_product_id);
CREATE INDEX IF NOT EXISTS idx_unit_conversions_date ON unit_conversions(conversion_date DESC);
