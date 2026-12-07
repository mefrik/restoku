-- Creating an order requires reading the product catalog even when menu
-- management access is disabled for the employee.
ALTER POLICY "Menu items can be viewed with permission" ON public.menu_items
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );

ALTER POLICY "Menu categories can be viewed with permission" ON public.menu_categories
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );

ALTER POLICY "Menu variants can be viewed with permission" ON public.menu_variants
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );

ALTER POLICY "Menu addon groups can be viewed with permission" ON public.menu_addon_groups
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );

ALTER POLICY "Menu addons can be viewed with permission" ON public.menu_addons
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );

ALTER POLICY "Menu item addon groups can be viewed with permission" ON public.menu_item_addon_groups
  USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.create')
  );
