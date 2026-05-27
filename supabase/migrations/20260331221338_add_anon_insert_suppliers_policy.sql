/*
  # Allow anonymous users to insert suppliers
  
  1. Changes
    - Add policy to allow anonymous users to insert suppliers
    - This is needed for the CSV import and product sync functionality
  
  2. Security
    - Anonymous users can insert suppliers for data import purposes
*/

CREATE POLICY "Anonymous users can insert suppliers"
  ON suppliers FOR INSERT
  TO anon
  WITH CHECK (true);