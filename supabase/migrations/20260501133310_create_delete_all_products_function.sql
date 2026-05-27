/*
  # Create delete_all_products function

  Fast bulk deletion of all products and related data for inventory reset.
  Uses SECURITY DEFINER to bypass RLS and TRUNCATE for performance.
  Only callable by authenticated or anon roles — no external data accepted.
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
BEGIN
  -- Delete sale_items first (FK child of products via product_id — soft reference, but clean anyway)
  DELETE FROM public.sale_items;
  GET DIAGNOSTICS deleted_sale_items = ROW_COUNT;

  -- Delete product_entries
  DELETE FROM public.product_entries;
  GET DIAGNOSTICS deleted_entries = ROW_COUNT;

  -- Delete product_store_stock
  DELETE FROM public.product_store_stock;

  -- Delete all products
  DELETE FROM public.products;
  GET DIAGNOSTICS deleted_products = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_products', deleted_products,
    'deleted_entries', deleted_entries,
    'deleted_sale_items', deleted_sale_items
  );
END;
$$;

-- Grant execute to anon and authenticated
GRANT EXECUTE ON FUNCTION delete_all_products() TO anon;
GRANT EXECUTE ON FUNCTION delete_all_products() TO authenticated;
