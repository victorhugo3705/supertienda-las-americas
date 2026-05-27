/*
  # Fix confirm_stock_transfer - use products table as stock source of truth

  The previous version used COALESCE(pss.stock_warehouse, p.stock_warehouse) which
  gave priority to product_store_stock over the products table. When users edit
  stock directly on the products table (via inventory), product_store_stock becomes
  stale and the transfer fails incorrectly.

  Fix: always use products table for stock verification and deduction. Update
  product_store_stock only to keep it loosely in sync, but don't rely on it for
  availability checks.
*/

CREATE OR REPLACE FUNCTION confirm_stock_transfer(
  p_transfer_id uuid,
  p_confirmed_by text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_transfer stock_transfers%ROWTYPE;
  v_item stock_transfer_items%ROWTYPE;
  v_from_stock numeric;
BEGIN
  SELECT * INTO v_transfer FROM stock_transfers WHERE id = p_transfer_id;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Transferencia no encontrada');
  END IF;
  IF v_transfer.status != 'pending' THEN
    RETURN json_build_object('success', false, 'error', 'La transferencia ya fue procesada');
  END IF;

  FOR v_item IN SELECT * FROM stock_transfer_items WHERE transfer_id = p_transfer_id LOOP

    IF v_item.from_stock_type = 'warehouse' THEN
      -- Use products table as source of truth for stock verification
      SELECT COALESCE(stock_warehouse, 0) INTO v_from_stock
      FROM products WHERE id = v_item.product_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en bodega para: ' || v_item.product_name ||
          '. Disponible: ' || COALESCE(v_from_stock, 0)::text || ', requerido: ' || v_item.quantity::text);
      END IF;

      -- Deduct from products table
      UPDATE products
      SET stock_warehouse = GREATEST(0, stock_warehouse - v_item.quantity)
      WHERE id = v_item.product_id;

      -- Keep product_store_stock in sync (best-effort)
      UPDATE product_store_stock
      SET stock_warehouse = GREATEST(0, stock_warehouse - v_item.quantity), updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

    ELSE
      -- Exhibition
      SELECT COALESCE(stock_exhibition, 0) INTO v_from_stock
      FROM products WHERE id = v_item.product_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en exhibición para: ' || v_item.product_name ||
          '. Disponible: ' || COALESCE(v_from_stock, 0)::text || ', requerido: ' || v_item.quantity::text);
      END IF;

      UPDATE products
      SET stock_exhibition = GREATEST(0, stock_exhibition - v_item.quantity)
      WHERE id = v_item.product_id;

      UPDATE product_store_stock
      SET stock_exhibition = GREATEST(0, stock_exhibition - v_item.quantity), updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;
    END IF;

    -- Add stock to destination
    IF v_item.to_stock_type = 'warehouse' THEN
      UPDATE products
      SET stock_warehouse = stock_warehouse + v_item.quantity
      WHERE id = v_item.product_id;

      INSERT INTO product_store_stock (product_id, store_id, stock_warehouse, stock_exhibition, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_warehouse = product_store_stock.stock_warehouse + v_item.quantity, updated_at = now();

    ELSE
      UPDATE products
      SET stock_exhibition = stock_exhibition + v_item.quantity
      WHERE id = v_item.product_id;

      INSERT INTO product_store_stock (product_id, store_id, stock_exhibition, stock_warehouse, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_exhibition = product_store_stock.stock_exhibition + v_item.quantity, updated_at = now();
    END IF;

  END LOOP;

  UPDATE stock_transfers
  SET status = 'confirmed', confirmed_by = p_confirmed_by, confirmed_at = now()
  WHERE id = p_transfer_id;

  RETURN json_build_object('success', true, 'transfer_number', v_transfer.transfer_number);
END;
$$;
