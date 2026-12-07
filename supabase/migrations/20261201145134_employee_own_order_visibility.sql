-- Staff may read only their own transactions. Guest QR orders stay visible to
-- staff, and the kitchen permission keeps the operational queue shared.

CREATE POLICY employee_orders_select_own_or_queue
  ON public.orders AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    (SELECT private.can_view_employee_inventory_record(restaurant_id, created_by))
    OR qr_session_id IS NOT NULL
    OR (SELECT private.has_restaurant_permission(restaurant_id, 'kitchen.view'))
  );

-- Kitchen users need shared access to order and item data used by the kitchen
-- screen. This is still subject to the kitchen module permission.
CREATE POLICY kitchen_can_view_orders
  ON public.orders AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT private.has_restaurant_permission(restaurant_id, 'kitchen.view')));

CREATE POLICY employee_order_items_select_own_or_queue
  ON public.order_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.restaurant_id = order_items.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
          OR (SELECT private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'))
        )
    )
  );

CREATE POLICY kitchen_can_view_order_items
  ON public.order_items AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT private.has_restaurant_permission(restaurant_id, 'kitchen.view')));

CREATE POLICY employee_order_item_variants_select_own_or_queue
  ON public.order_item_variants AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id AND o.restaurant_id = oi.restaurant_id
      WHERE oi.id = order_item_variants.order_item_id
        AND oi.restaurant_id = order_item_variants.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
          OR (SELECT private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'))
        )
    )
  );

CREATE POLICY kitchen_can_view_order_item_variants
  ON public.order_item_variants AS PERMISSIVE FOR SELECT TO authenticated
  USING ((SELECT private.has_restaurant_permission(restaurant_id, 'kitchen.view')));

CREATE POLICY employee_order_payments_select_own
  ON public.order_payments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_payments.order_id
        AND o.restaurant_id = order_payments.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
        )
    )
  );

CREATE POLICY employee_order_status_history_select_own
  ON public.order_status_history AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_status_history.order_id
        AND o.restaurant_id = order_status_history.restaurant_id
        AND (
          (SELECT private.can_view_employee_inventory_record(o.restaurant_id, o.created_by))
          OR o.qr_session_id IS NOT NULL
        )
    )
  );
