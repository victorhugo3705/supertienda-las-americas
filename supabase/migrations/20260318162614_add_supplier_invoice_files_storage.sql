/*
  # Add Supplier Invoice Files Storage and Fields

  1. Storage
    - Create `supplier-invoices` bucket for storing XML and PDF invoice files from suppliers
    - Configure policies to allow authenticated users to upload and read files
    - Allow anonymous users to read files (for display in app)

  2. Table Changes
    - Add `invoice_xml_url` column to `product_entries` table for storing XML file path
    - Add `invoice_pdf_url` column to `product_entries` table for storing PDF/RIDE file path

  3. Security
    - Storage policies allow authenticated users to manage their invoice files
    - Anonymous users can read files for display purposes
*/

-- Create storage bucket for supplier invoice files
INSERT INTO storage.buckets (id, name, public)
VALUES ('supplier-invoices', 'supplier-invoices', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for supplier-invoices bucket
CREATE POLICY "Authenticated users can upload supplier invoice files"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'supplier-invoices');

CREATE POLICY "Authenticated users can update supplier invoice files"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'supplier-invoices')
  WITH CHECK (bucket_id = 'supplier-invoices');

CREATE POLICY "Authenticated users can delete supplier invoice files"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'supplier-invoices');

CREATE POLICY "Anyone can view supplier invoice files"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'supplier-invoices');

-- Add invoice file columns to product_entries table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'invoice_xml_url'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN invoice_xml_url text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'product_entries' AND column_name = 'invoice_pdf_url'
  ) THEN
    ALTER TABLE product_entries ADD COLUMN invoice_pdf_url text;
  END IF;
END $$;