/*
  # Create Storage Policies for Invoice Photos

  1. Storage Policies
    - Allow anyone to upload invoice photos
    - Allow anyone to view invoice photos
    - Allow anyone to delete invoice photos

  ## Important Notes
  - This allows employees to upload invoice photos when adding products
  - Photos are publicly accessible for admin review
*/

-- Drop existing policies if they exist
DO $$
BEGIN
  DROP POLICY IF EXISTS "Anyone can upload invoice photos" ON storage.objects;
  DROP POLICY IF EXISTS "Anyone can view invoice photos" ON storage.objects;
  DROP POLICY IF EXISTS "Anyone can update invoice photos" ON storage.objects;
  DROP POLICY IF EXISTS "Anyone can delete invoice photos" ON storage.objects;
EXCEPTION
  WHEN undefined_object THEN NULL;
END $$;

-- Create storage policies for invoice-photos bucket
CREATE POLICY "Anyone can upload invoice photos"
  ON storage.objects FOR INSERT
  TO public
  WITH CHECK (bucket_id = 'invoice-photos');

CREATE POLICY "Anyone can view invoice photos"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'invoice-photos');

CREATE POLICY "Anyone can update invoice photos"
  ON storage.objects FOR UPDATE
  TO public
  USING (bucket_id = 'invoice-photos')
  WITH CHECK (bucket_id = 'invoice-photos');

CREATE POLICY "Anyone can delete invoice photos"
  ON storage.objects FOR DELETE
  TO public
  USING (bucket_id = 'invoice-photos');