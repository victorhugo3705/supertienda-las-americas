/*
  # Change Stock Fields to Decimal

  1. Changes
    - Changes `stock_warehouse` from integer to numeric(10,2) to support decimal values
    - Changes `stock_exhibition` from integer to numeric(10,2) to support decimal values
    - Changes `total_units` in product_entries from integer to numeric(10,2)
    - Changes `units_per_box` in product_entries from integer to numeric(10,2)

  2. Why
    - Products sold by weight (chicken, meat, fruits) need to store fractional pounds (e.g., 4.5 lbs, 3.78 lbs)
    - The current integer type rounds values, causing incorrect cost calculations
    - Example: 4.5 lbs rounded to 5 lbs makes $7.43 / 5 = $1.49 instead of $7.43 / 4.5 = $1.65

  3. Impact
    - All existing integer values will be preserved (5 becomes 5.00)
    - New entries can now store decimal values accurately
    - Unit cost calculations will be exact
*/

-- Change stock_warehouse to decimal in products table
ALTER TABLE products
ALTER COLUMN stock_warehouse TYPE numeric(10,2) USING stock_warehouse::numeric(10,2);

-- Change stock_exhibition to decimal in products table
ALTER TABLE products
ALTER COLUMN stock_exhibition TYPE numeric(10,2) USING stock_exhibition::numeric(10,2);

-- Change total_units to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN total_units TYPE numeric(10,2) USING total_units::numeric(10,2);

-- Change units_per_box to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN units_per_box TYPE numeric(10,2) USING units_per_box::numeric(10,2);

-- Change warehouse_stock_before to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN warehouse_stock_before TYPE numeric(10,2) USING warehouse_stock_before::numeric(10,2);

-- Change exhibition_stock_before to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN exhibition_stock_before TYPE numeric(10,2) USING exhibition_stock_before::numeric(10,2);

-- Change warehouse_stock_after to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN warehouse_stock_after TYPE numeric(10,2) USING warehouse_stock_after::numeric(10,2);

-- Change exhibition_stock_after to decimal in product_entries table
ALTER TABLE product_entries
ALTER COLUMN exhibition_stock_after TYPE numeric(10,2) USING exhibition_stock_after::numeric(10,2);
