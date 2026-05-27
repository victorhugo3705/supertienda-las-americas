/*
  # Fix confirm_stock_transfer function

  The previous version only updated product_store_stock but never updated
  the main products table (stock_warehouse / stock_exhibition).
  This fix ensures both tables are kept in sync when a transfer is confirmed.

  Changes:
  - After reducing stock on origin store, also reduce products table stock
  - After increasing stock on destination store, also increase products table stock
  - If product doesn't exist in product_store_stock for origin, fall back to products table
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
  -- Verify transfer exists and is pending
  SELECT * INTO v_transfer FROM stock_transfers WHERE id = p_transfer_id;
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Transferencia no encontrada');
  END IF;
  IF v_transfer.status != 'pending' THEN
    RETURN json_build_object('success', false, 'error', 'La transferencia ya fue procesada');
  END IF;

  FOR v_item IN SELECT * FROM stock_transfer_items WHERE transfer_id = p_transfer_id LOOP

    IF v_item.from_stock_type = 'warehouse' THEN
      -- Get available stock: prefer product_store_stock, fallback to products table
      SELECT COALESCE(pss.stock_warehouse, p.stock_warehouse, 0) INTO v_from_stock
      FROM products p
      LEFT JOIN product_store_stock pss ON pss.product_id = p.id AND pss.store_id = v_transfer.from_store_id
      WHERE p.id = v_item.product_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en bodega para: ' || v_item.product_name ||
          '. Disponible: ' || COALESCE(v_from_stock, 0)::text || ', requerido: ' || v_item.quantity::text);
      END IF;

      -- Reduce origin in product_store_stock
      UPDATE product_store_stock
      SET stock_warehouse = stock_warehouse - v_item.quantity, updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

      -- Reduce origin in main products table
      UPDATE products
      SET stock_warehouse = GREATEST(0, stock_warehouse - v_item.quantity)
      WHERE id = v_item.product_id;

    ELSE
      SELECT COALESCE(pss.stock_exhibition, p.stock_exhibition, 0) INTO v_from_stock
      FROM products p
      LEFT JOIN product_store_stock pss ON pss.product_id = p.id AND pss.store_id = v_transfer.from_store_id
      WHERE p.id = v_item.product_id;

      IF COALESCE(v_from_stock, 0) < v_item.quantity THEN
        RETURN json_build_object('success', false, 'error',
          'Stock insuficiente en exhibición para: ' || v_item.product_name ||
          '. Disponible: ' || COALESCE(v_from_stock, 0)::text || ', requerido: ' || v_item.quantity::text);
      END IF;

      -- Reduce origin in product_store_stock
      UPDATE product_store_stock
      SET stock_exhibition = stock_exhibition - v_item.quantity, updated_at = now()
      WHERE product_id = v_item.product_id AND store_id = v_transfer.from_store_id;

      -- Reduce origin in main products table
      UPDATE products
      SET stock_exhibition = GREATEST(0, stock_exhibition - v_item.quantity)
      WHERE id = v_item.product_id;
    END IF;

    -- Increase destination in product_store_stock
    IF v_item.to_stock_type = 'warehouse' THEN
      INSERT INTO product_store_stock (product_id, store_id, stock_warehouse, stock_exhibition, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_warehouse = product_store_stock.stock_warehouse + v_item.quantity, updated_at = now();

      -- Increase destination in main products table
      UPDATE products
      SET stock_warehouse = stock_warehouse + v_item.quantity
      WHERE id = v_item.product_id;

    ELSE
      INSERT INTO product_store_stock (product_id, store_id, stock_exhibition, stock_warehouse, min_stock)
      VALUES (v_item.product_id, v_transfer.to_store_id, v_item.quantity, 0, 5)
      ON CONFLICT (product_id, store_id) DO UPDATE
      SET stock_exhibition = product_store_stock.stock_exhibition + v_item.quantity, updated_at = now();

      -- Increase destination in main products table
      UPDATE products
      SET stock_exhibition = stock_exhibition + v_item.quantity
      WHERE id = v_item.product_id;
    END IF;

  END LOOP;

  -- Mark transfer as confirmed
  UPDATE stock_transfers
  SET status = 'confirmed', confirmed_by = p_confirmed_by, confirmed_at = now()
  WHERE id = p_transfer_id;

  RETURN json_build_object('success', true, 'transfer_number', v_transfer.transfer_number);
END;
$$;
