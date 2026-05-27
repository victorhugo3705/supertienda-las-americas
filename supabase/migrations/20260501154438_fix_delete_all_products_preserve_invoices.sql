/*
  # Fix delete_all_products to preserve supplier invoices

  The previous version deleted ALL product_entries which also wiped out
  supplier invoices stored in that table. This version only deletes
  product_entries that are pure stock-adjustment/import records (those
  linked to a product that is about to be deleted), and leaves any
  product_entries that have invoice_number set (supplier invoice lines).

  Changes:
  - Recreate delete_all_products() to skip product_entries with invoice data
  - product_entries rows with invoice_number IS NOT NULL are supplier invoices
    and must be preserved (their product_id FKs will become NULL-safe via SET NULL)
*/

-- First ensure the FK from product_entries to products allows NULL so we
-- can delete products without cascading into invoice lines.
ALTER TABLE public.product_entries
  DROP CONSTRAINT IF EXISTS product_entries_product_id_fkey;

ALTER TABLE public.product_entries
  ADD CONSTRAINT product_entries_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

-- Recreate the function preserving supplier invoice entries
CREATE OR REPLACE FUNCTION public.delete_all_products()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_products integer;
  deleted_entries integer;
  deleted_sale_items integer;
  deleted_transfer_items integer;
BEGIN
  -- Delete stock_transfer_items (FK → products)
  DELETE FROM public.stock_transfer_items;
  GET DIAGNOSTICS deleted_transfer_items = ROW_COUNT;

  -- Delete sale_items (FK → products)
  DELETE FROM public.sale_items;
  GET DIAGNOSTICS deleted_sale_items = ROW_COUNT;

  -- Delete product_store_stock (FK → products)
  DELETE FROM public.product_store_stock;

  -- Delete ONLY product_entries that are NOT supplier invoices
  -- (supplier invoice lines have invoice_number set)
  DELETE FROM public.product_entries
  WHERE invoice_number IS NULL OR invoice_number = '';
  GET DIAGNOSTICS deleted_entries = ROW_COUNT;

  -- Delete all products (product_entries with invoice_number will have
  -- product_id set to NULL via ON DELETE SET NULL constraint above)
  DELETE FROM public.products;
  GET DIAGNOSTICS deleted_products = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_products', deleted_products,
    'deleted_entries', deleted_entries,
    'deleted_sale_items', deleted_sale_items,
    'deleted_transfer_items', deleted_transfer_items
  );
END;
$$;
