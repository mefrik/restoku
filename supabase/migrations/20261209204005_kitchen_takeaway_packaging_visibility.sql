ALTER POLICY "Users can view order item packaging"
  ON public.order_item_packaging
  USING (
    private.has_restaurant_permission(restaurant_id, 'order.detail.view')
    OR private.has_restaurant_permission(restaurant_id, 'kitchen.view')
  );

ALTER POLICY employee_order_item_packaging_select_own
  ON public.order_item_packaging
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
          OR (SELECT private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'))
        )
    )
  );
