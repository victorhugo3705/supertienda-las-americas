/*
  # Change sale_items.quantity from integer to numeric

  ## Problem
  Products sold by weight have decimal quantities (e.g. 3.5 kg), but the
  quantity column was integer, causing "invalid input syntax for type integer"
  errors when completing a sale.

  ## Changes
  - Alter `sale_items.quantity` from integer to numeric to support decimal quantities
*/

ALTER TABLE sale_items ALTER COLUMN quantity TYPE numeric USING quantity::numeric;
