/*
  # Add sold_by_weight to products

  1. Changes
    - `products`: adds `sold_by_weight` boolean column (default false)
      - When true, the POS allows decimal quantities (e.g. 1.5 kg, 0.8 kg)
      - Stock check uses >= instead of integer comparison
*/

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS sold_by_weight boolean DEFAULT false;
