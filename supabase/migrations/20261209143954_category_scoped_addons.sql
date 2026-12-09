ALTER TABLE public.menu_addon_groups
  ADD COLUMN category_id uuid;

ALTER TABLE public.menu_addon_groups
  ADD CONSTRAINT menu_addon_groups_category_restaurant_fk
  FOREIGN KEY (category_id, restaurant_id)
  REFERENCES public.menu_categories(id, restaurant_id)
  ON DELETE SET NULL (category_id);

CREATE INDEX idx_menu_addon_groups_category
  ON public.menu_addon_groups(restaurant_id, category_id);
