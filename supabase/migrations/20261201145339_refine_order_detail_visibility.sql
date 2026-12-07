-- Fold the kitchen permission into existing read policies so queue users retain
-- access without creating additional permissive policies.
DROP POLICY kitchen_can_view_orders ON public.orders;
ALTER POLICY "Users can view orders" ON public.orders
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.view')
    OR private.has_restaurant_permission(restaurant_id, 'kitchen.view')
  );

DROP POLICY kitchen_can_view_order_items ON public.order_items;
ALTER POLICY "Users can view order items" ON public.order_items
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.view')
    OR private.has_restaurant_permission(restaurant_id, 'kitchen.view')
  );

DROP POLICY kitchen_can_view_order_item_variants ON public.order_item_variants;
ALTER POLICY "Users can view order item variants" ON public.order_item_variants
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.detail.view')
    OR private.has_restaurant_permission(restaurant_id, 'kitchen.view')
  );

ALTER POLICY "Users can view order item addons" ON public.order_item_addons
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.detail.view')
    OR private.has_restaurant_permission(restaurant_id, 'kitchen.view')
  );

CREATE POLICY employee_order_item_addons_select_own_or_queue
  ON public.order_item_addons AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id AND o.restaurant_id = oi.restaurant_id
      WHERE oi.id = order_item_addons.order_item_id
        AND oi.restaurant_id = order_item_addons.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
          OR (SELECT private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'))
        )
    )
  );

CREATE POLICY employee_order_item_packaging_select_own
  ON public.order_item_packaging AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id AND o.restaurant_id = oi.restaurant_id
      WHERE oi.id = order_item_packaging.order_item_id
        AND oi.restaurant_id = order_item_packaging.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
        )
    )
  );

CREATE POLICY employee_order_item_recipe_components_select_own
  ON public.order_item_recipe_components AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id AND o.restaurant_id = oi.restaurant_id
      WHERE oi.id = order_item_recipe_components.order_item_id
        AND oi.restaurant_id = order_item_recipe_components.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
        )
    )
  );

CREATE POLICY employee_order_refunds_select_own
  ON public.order_refunds AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_payments op
      JOIN public.orders o ON o.id = op.order_id AND o.restaurant_id = op.restaurant_id
      WHERE op.id = order_refunds.payment_id
        AND op.restaurant_id = order_refunds.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
        )
    )
  );
