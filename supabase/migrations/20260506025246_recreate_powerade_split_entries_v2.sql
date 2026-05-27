/*
  # Recreate 5 POWERADE split entries lost from 1MZ+2MOR+1MUZ+1MML+1MUP
*/
INSERT INTO product_entries (
  product_name, supplier, supplier_id, invoice_number, invoice_value,
  entry_date, boxes_or_packs, units_per_box, total_units, category,
  iva_percentage, price_pv, price_pv_sta, price_wholesale, price_special, price_box,
  entry_type, payment_status, amount_paid, store_id, invoice_total_oficial
) VALUES
  ('POWERADE MANZANA 1L',  'AC BEBIDAS ECUADOR ACBE CIA.LTDA.', null, '009-020-003013680',  8.00, '2026-05-02', 1, 12, 12, 'importado-sri', 15, 0, 0, 0, 0, 0, 'sri_imported', 'pending', 0, null, 330.08),
  ('POWERADE MORA 1L',     'AC BEBIDAS ECUADOR ACBE CIA.LTDA.', null, '009-020-003013680', 16.00, '2026-05-02', 2, 12, 24, 'importado-sri', 15, 0, 0, 0, 0, 0, 'sri_imported', 'pending', 0, null, 330.08),
  ('POWERADE UVA 1L',      'AC BEBIDAS ECUADOR ACBE CIA.LTDA.', null, '009-020-003013680',  8.00, '2026-05-02', 1, 12, 12, 'importado-sri', 15, 0, 0, 0, 0, 0, 'sri_imported', 'pending', 0, null, 330.08),
  ('POWERADE MARACUYA 1L', 'AC BEBIDAS ECUADOR ACBE CIA.LTDA.', null, '009-020-003013680',  8.00, '2026-05-02', 1, 12, 12, 'importado-sri', 15, 0, 0, 0, 0, 0, 'sri_imported', 'pending', 0, null, 330.08),
  ('POWERADE UVAS 1L',     'AC BEBIDAS ECUADOR ACBE CIA.LTDA.', null, '009-020-003013680',  8.00, '2026-05-02', 1, 12, 12, 'importado-sri', 15, 0, 0, 0, 0, 0, 'sri_imported', 'pending', 0, null, 330.08);
