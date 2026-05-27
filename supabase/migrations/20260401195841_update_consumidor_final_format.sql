/*
  # Update Consumidor Final Format

  1. Changes
    - Updates any existing CONSUMIDOR FINAL customer records to use the correct SRI format
    - Changes identification from 13 digits (9999999999999) to 10 digits (9999999999)
    - Sets telefono to '9999999999'
    - Sets direccion to 'S/N'
    - Sets email to 'consumidorfinal@example.com' if empty

  2. Purpose
    - Ensures compliance with SRI requirements for Consumidor Final invoices
    - The SRI requires specific format: 9999999999 (10 nines) not 13
*/

-- Update any existing consumidor final records with old format (13 nines)
UPDATE customers
SET 
  identificacion = '9999999999',
  telefono = '9999999999',
  direccion = 'S/N',
  email = 'consumidorfinal@example.com'
WHERE 
  identificacion = '9999999999999' 
  OR (razon_social ILIKE 'CONSUMIDOR FINAL' AND identificacion != '9999999999');

-- Also update any customer records that might have empty fields for consumidor final
UPDATE customers
SET 
  telefono = COALESCE(NULLIF(telefono, ''), '9999999999'),
  direccion = COALESCE(NULLIF(direccion, ''), 'S/N'),
  email = COALESCE(NULLIF(email, ''), 'consumidorfinal@example.com')
WHERE 
  identificacion = '9999999999' 
  AND razon_social = 'CONSUMIDOR FINAL';