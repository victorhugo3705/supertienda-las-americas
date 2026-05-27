/*
  # Fix delete_all_products to respect all FK constraints

  Deletes child tables in correct order before deleting products:
  - stock_transfer_items (FK → products)
  - sale_items (FK → products)
  - product_store_stock (FK → products)
  - product_entries (FK → products)
  - products
*/

CREATE OR REPLACE FUNCTION delete_all_products()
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

  -- Delete product_entries (FK → products)
  DELETE FROM public.product_entries;
  GET DIAGNOSTICS deleted_entries = ROW_COUNT;

  -- Finally delete all products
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

GRANT EXECUTE ON FUNCTION delete_all_products() TO anon;
GRANT EXECUTE ON FUNCTION delete_all_products() TO authenticated;
