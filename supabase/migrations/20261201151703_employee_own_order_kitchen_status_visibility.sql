-- Order screens also need kitchen event status to render each item in the
-- order. Employees with order.view see events for their own orders; kitchen
-- users retain shared queue access.
ALTER POLICY "Users can view kitchen events" ON public.order_kitchen_events
  USING (
    private.has_restaurant_permission(restaurant_id, 'kitchen.view')
    OR private.has_restaurant_permission(restaurant_id, 'order.view')
  );

CREATE POLICY employee_order_kitchen_events_select_own_or_queue
  ON public.order_kitchen_events AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_kitchen_events.order_id
        AND o.restaurant_id = order_kitchen_events.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
          OR (SELECT private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'))
        )
    )
  );
