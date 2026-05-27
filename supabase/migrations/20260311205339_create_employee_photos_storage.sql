-- Create Storage Bucket for Employee Photos
-- 1. New Storage
--    - Creates employee-photos bucket for storing profile pictures
--    - Public access for displaying images
--    - File size limit: 5MB
--    - Allowed file types: image/*
-- 2. Security
--    - Only authenticated users can upload
--    - Public read access for displaying photos
--    - RLS policies for upload permissions

-- Create storage bucket for employee photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'employee-photos',
  'employee-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Authenticated users can upload employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Public can view employee photos" ON storage.objects;

-- Allow authenticated users to upload photos
CREATE POLICY "Authenticated users can upload employee photos"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'employee-photos');

-- Allow authenticated users to update their uploads
CREATE POLICY "Authenticated users can update employee photos"
ON storage.objects
FOR UPDATE
TO authenticated
USING (bucket_id = 'employee-photos')
WITH CHECK (bucket_id = 'employee-photos');

-- Allow authenticated users to delete photos
CREATE POLICY "Authenticated users can delete employee photos"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'employee-photos');

-- Allow public read access to employee photos
CREATE POLICY "Public can view employee photos"
ON storage.objects
FOR SELECT
TO public
USING (bucket_id = 'employee-photos');