CREATE OR REPLACE FUNCTION public.complete_order(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order RECORD;
  v_paid NUMERIC(14,2);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT o.* INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'order.complete') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.order_status = 'completed' THEN RETURN v_order.id; END IF;
  IF v_order.order_status <> 'ready' THEN RAISE EXCEPTION 'Only ready orders can be completed'; END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN LATERAL (
      SELECT e.event_type
      FROM public.order_kitchen_events e
      WHERE e.order_item_id = oi.id
        AND e.restaurant_id = oi.restaurant_id
      ORDER BY e.event_sequence DESC
      LIMIT 1
    ) latest ON true
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
      AND latest.event_type NOT IN ('ready', 'served')
  ) THEN
    RAISE EXCEPTION 'Some order items are not ready for delivery';
  END IF;

  SELECT COALESCE(SUM(p.amount), 0) INTO v_paid
  FROM public.order_payments p
  WHERE p.order_id = v_order.id
    AND p.restaurant_id = v_order.restaurant_id
    AND p.payment_status = 'completed';
  IF v_paid < v_order.total_amount THEN
    RAISE EXCEPTION 'Order is not fully paid. Outstanding balance: %',
      GREATEST(v_order.total_amount - v_paid, 0);
  END IF;

  UPDATE public.orders
  SET order_status = 'completed', completed_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id;
  RETURN v_order.id;
END;
$function$;