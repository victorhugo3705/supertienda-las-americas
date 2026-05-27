/*
  # Add 'inventory' module to work_sessions

  This migration adds the 'inventory' module type to the work_sessions table constraint
  to allow employees to log in to the general inventory module using their inventory_password.

  1. Changes
    - Drop existing module check constraint
    - Add new constraint that includes 'inventory' as a valid module type
*/

-- Drop the existing constraint
ALTER TABLE work_sessions DROP CONSTRAINT IF EXISTS work_sessions_module_check;

-- Add new constraint with 'inventory' included
ALTER TABLE work_sessions ADD CONSTRAINT work_sessions_module_check 
  CHECK (module IN ('pos', 'inventory', 'inventory_exhibition', 'inventory_warehouse'));
