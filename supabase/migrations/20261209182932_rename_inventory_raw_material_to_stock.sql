-- Rename the inventory type to match the product's user-facing stock terminology.
ALTER TYPE public.inventory_item_type
  RENAME VALUE 'raw_material' TO 'stock';

-- Keep the seeded cancellation reason consistent with the updated terminology.
UPDATE public.restaurant_cancellation_reasons
SET name = 'Menu atau stok tidak tersedia'
WHERE name = 'Menu atau bahan tidak tersedia';
