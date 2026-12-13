ALTER TABLE public.restaurant_settings
  ADD COLUMN IF NOT EXISTS table_sort_mode text NOT NULL DEFAULT 'name'
  CHECK (table_sort_mode IN ('created_at', 'area', 'name'));
