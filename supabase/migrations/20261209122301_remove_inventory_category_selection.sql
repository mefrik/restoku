-- Keep existing category assignments intact while allowing items without a category.
ALTER TABLE public.inventory_items
  ALTER COLUMN category_id DROP NOT NULL;
