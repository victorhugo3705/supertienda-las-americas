/*
  # Add Product Entry Tracking and Extended Product Fields

  1. New Tables
    - `product_entries`
      - `id` (uuid, primary key)
      - `product_id` (uuid, references products)
      - `product_name` (text)
      - `category` (text)
      - `boxes_or_packs` (integer) - Number of boxes/packs received
      - `units_per_box` (integer) - Units per box
      - `total_units` (integer) - Calculated: boxes × units_per_box
      - `iva_percentage` (numeric) - IVA percentage
      - `supplier` (text) - Supplier name
      - `invoice_number` (text) - Invoice number
      - `invoice_value` (numeric) - Total invoice value
      - `price_pv` (numeric) - Public sale price
      - `price_pv_sta` (numeric) - Special price
      - `invoice_photo_url` (text) - URL to invoice photo in storage
      - `warehouse_stock_before` (integer) - Stock in warehouse before entry
      - `exhibition_stock_before` (integer) - Stock in exhibition before entry
      - `warehouse_stock_after` (integer) - Stock in warehouse after entry
      - `exhibition_stock_after` (integer) - Stock in exhibition after entry
      - `user_id` (uuid, references users)
      - `user_name` (text)
      - `created_at` (timestamptz)
      - `entry_date` (date) - Date of entry for filtering

  2. New Columns for Products Table
    - `iva_percentage` (numeric) - Last IVA percentage used
    - `supplier` (text) - Last supplier used
    - `price_pv` (numeric) - Public sale price
    - `price_pv_sta` (numeric) - Special price
    - `units_per_box` (integer) - Units per box/pack

  3. Security
    - Enable RLS on `product_entries` table
    - Add policies for all users to manage entries

  ## Important Notes
  - All incoming products go to warehouse first
  - System tracks stock before and after each entry
  - Invoice photos are stored in Supabase storage
  - Date filtering allows daily/weekly/monthly/yearly reports
*/

-- Add new columns to products table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'iva_percentage'
  ) THEN
    ALTER TABLE products ADD COLUMN iva_percentage numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'supplier'
  ) THEN
    ALTER TABLE products ADD COLUMN supplier text DEFAULT '';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'price_pv'
  ) THEN
    ALTER TABLE products ADD COLUMN price_pv numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'price_pv_sta'
  ) THEN
    ALTER TABLE products ADD COLUMN price_pv_sta numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'products' AND column_name = 'units_per_box'
  ) THEN
    ALTER TABLE products ADD COLUMN units_per_box integer DEFAULT 1;
  END IF;
END $$;

-- Create product_entries table
CREATE TABLE IF NOT EXISTS product_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  category text NOT NULL,
  boxes_or_packs integer NOT NULL DEFAULT 0,
  units_per_box integer NOT NULL DEFAULT 1,
  total_units integer NOT NULL DEFAULT 0,
  iva_percentage numeric NOT NULL DEFAULT 0,
  supplier text NOT NULL DEFAULT '',
  invoice_number text NOT NULL DEFAULT '',
  invoice_value numeric NOT NULL DEFAULT 0,
  price_pv numeric NOT NULL DEFAULT 0,
  price_pv_sta numeric NOT NULL DEFAULT 0,
  invoice_photo_url text,
  warehouse_stock_before integer NOT NULL DEFAULT 0,
  exhibition_stock_before integer NOT NULL DEFAULT 0,
  warehouse_stock_after integer NOT NULL DEFAULT 0,
  exhibition_stock_after integer NOT NULL DEFAULT 0,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now(),
  entry_date date DEFAULT CURRENT_DATE
);

-- Enable RLS on product_entries
ALTER TABLE product_entries ENABLE ROW LEVEL SECURITY;

-- Policies for product_entries
CREATE POLICY "Anyone can view product entries"
  ON product_entries FOR SELECT
  USING (true);

CREATE POLICY "Anyone can insert product entries"
  ON product_entries FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update product entries"
  ON product_entries FOR UPDATE
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can delete product entries"
  ON product_entries FOR DELETE
  USING (true);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_product_entries_entry_date ON product_entries(entry_date DESC);
CREATE INDEX IF NOT EXISTS idx_product_entries_created_at ON product_entries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_entries_product_name ON product_entries(product_name);
CREATE INDEX IF NOT EXISTS idx_product_entries_product_id ON product_entries(product_id);