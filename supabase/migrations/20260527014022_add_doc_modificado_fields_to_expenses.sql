
/*
  # Add docModificado fields to expenses table

  ## Summary
  For credit notes (document_type = '04'), the SRI ATS requires information about
  the original document that the credit note modifies. These 5 fields correspond
  to the XML element <docModificado> required by DIMM validation.

  ## New Columns
  - `cod_doc_modificado` - Type of original document (e.g. '01' = factura)
  - `estab_doc_modificado` - Establishment code of original document (e.g. '001')
  - `pto_emi_doc_modificado` - Emission point of original document (e.g. '002')
  - `sec_doc_modificado` - Sequential number of original document (e.g. '000147238')
  - `aut_doc_modificado` - Authorization number of original document (49 digits)

  ## Notes
  - Only applies to records where document_type = '04' (notas de credito)
  - All columns nullable since they only apply to credit notes
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'cod_doc_modificado'
  ) THEN
    ALTER TABLE expenses ADD COLUMN cod_doc_modificado text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'estab_doc_modificado'
  ) THEN
    ALTER TABLE expenses ADD COLUMN estab_doc_modificado text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'pto_emi_doc_modificado'
  ) THEN
    ALTER TABLE expenses ADD COLUMN pto_emi_doc_modificado text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'sec_doc_modificado'
  ) THEN
    ALTER TABLE expenses ADD COLUMN sec_doc_modificado text;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'expenses' AND column_name = 'aut_doc_modificado'
  ) THEN
    ALTER TABLE expenses ADD COLUMN aut_doc_modificado text;
  END IF;
END $$;
