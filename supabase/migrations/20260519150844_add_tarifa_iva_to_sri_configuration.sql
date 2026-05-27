/*
  # Add tarifa_iva to sri_configuration

  Adds a configurable IVA rate field to the SRI configuration table so the system
  can adapt automatically if the SRI changes the IVA rate (currently 15% in Ecuador).

  - New column: tarifa_iva (numeric, default 15) — current Ecuador IVA rate
  - This value is used across the ATS generator, retention calculator, and invoice generation
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sri_configuration' AND column_name = 'tarifa_iva'
  ) THEN
    ALTER TABLE sri_configuration ADD COLUMN tarifa_iva numeric(5,2) DEFAULT 15;
  END IF;
END $$;
