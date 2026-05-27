
/*
  # Fix swapped unit_cost and profit_per_unit values

  ## Problem
  Approximately 2174 products have their unit_cost and profit_per_unit values
  swapped. The symptom is unit_cost being extremely small (e.g. $0.01) while
  profit_per_unit is large (e.g. $1.44) which is physically impossible since
  profit cannot exceed price_pv.

  ## Detection Rule
  A product has swapped values when:
  - unit_cost is less than 10% of profit_per_unit (cost is suspiciously tiny)
  - profit_per_unit is less than price_pv (ensures the stored "profit" is actually a valid cost)
  - Both values are positive

  ## Fix
  For swapped products:
  - new unit_cost = old profit_per_unit  (the real cost was stored in profit column)
  - new profit_per_unit = price_pv - new unit_cost  (recalculate real profit)
  - recalculate total_potential_profit = new profit_per_unit * total_stock
*/

UPDATE products
SET
  unit_cost = profit_per_unit,
  profit_per_unit = price_pv - profit_per_unit,
  total_potential_profit = (price_pv - profit_per_unit) * (stock_exhibition + stock_warehouse)
WHERE
  unit_cost > 0
  AND profit_per_unit > 0
  AND unit_cost < profit_per_unit * 0.1
  AND profit_per_unit < price_pv;
