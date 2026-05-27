-- Update Storage Policies for Anonymous Access
-- Allow anonymous users (admin) to upload employee photos
-- Since admin doesn't use Supabase auth, we need to allow anon access

-- Drop existing authenticated-only policies
DROP POLICY IF EXISTS "Authenticated users can upload employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete employee photos" ON storage.objects;

-- Create new policies that allow anon access for employee-photos bucket
CREATE POLICY "Anyone can upload employee photos"
ON storage.objects
FOR INSERT
TO anon, authenticated
WITH CHECK (bucket_id = 'employee-photos');

CREATE POLICY "Anyone can update employee photos"
ON storage.objects
FOR UPDATE
TO anon, authenticated
USING (bucket_id = 'employee-photos')
WITH CHECK (bucket_id = 'employee-photos');

CREATE POLICY "Anyone can delete employee photos"
ON storage.objects
FOR DELETE
TO anon, authenticated
USING (bucket_id = 'employee-photos');