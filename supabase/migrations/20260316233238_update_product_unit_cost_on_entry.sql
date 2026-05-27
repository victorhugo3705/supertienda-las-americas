/*
  # Update Product Unit Cost on Entry
  
  1. Changes
    - Creates a trigger function to automatically update `product.unit_cost` when a new product entry is created
    - The trigger calculates the unit cost from the latest entry: invoice_value / total_units
    - This ensures the product table always has the most recent unit cost
  
  2. How it works
    - When a new product_entry is inserted, the trigger fires
    - It calculates: unit_cost = invoice_value / total_units
    - It updates the products table with the new unit_cost
  
  3. Security
    - The trigger runs with the permissions of the inserting user
    - No additional permissions needed
*/

-- Create trigger function to update product unit_cost
CREATE OR REPLACE FUNCTION update_product_unit_cost()
RETURNS TRIGGER AS $$
BEGIN
  -- Calculate and update the unit cost for the product
  IF NEW.total_units > 0 THEN
    UPDATE products
    SET unit_cost = NEW.invoice_value / NEW.total_units
    WHERE id = NEW.product_id;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop trigger if exists
DROP TRIGGER IF EXISTS trigger_update_product_unit_cost ON product_entries;

-- Create trigger on product_entries
CREATE TRIGGER trigger_update_product_unit_cost
  AFTER INSERT ON product_entries
  FOR EACH ROW
  EXECUTE FUNCTION update_product_unit_cost();
