/*
  # Fix RLS policies for sri_configuration table

  The table exists but is missing INSERT and UPDATE policies for anonymous users,
  which is how this app operates (no Supabase auth, uses anon key directly).

  1. Changes
    - Add INSERT policy for anon role
    - Add UPDATE policy for anon role
    - Add SELECT policy for anon role (if missing)
*/

DO $$
BEGIN
  -- SELECT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'sri_configuration' AND policyname = 'anon can read sri_configuration'
  ) THEN
    EXECUTE 'CREATE POLICY "anon can read sri_configuration"
      ON sri_configuration FOR SELECT TO anon USING (true)';
  END IF;

  -- INSERT
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'sri_configuration' AND policyname = 'anon can insert sri_configuration'
  ) THEN
    EXECUTE 'CREATE POLICY "anon can insert sri_configuration"
      ON sri_configuration FOR INSERT TO anon WITH CHECK (true)';
  END IF;

  -- UPDATE
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'sri_configuration' AND policyname = 'anon can update sri_configuration'
  ) THEN
    EXECUTE 'CREATE POLICY "anon can update sri_configuration"
      ON sri_configuration FOR UPDATE TO anon USING (true) WITH CHECK (true)';
  END IF;
END $$;
