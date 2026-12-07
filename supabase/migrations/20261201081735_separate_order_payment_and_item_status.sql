CREATE OR REPLACE FUNCTION private.try_complete_paid_served_order(
  p_order_id uuid,
  p_restaurant_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_paid_total numeric(14,2);
BEGIN
  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id
    AND o.restaurant_id = p_restaurant_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.order_status <> 'ready'::public.order_status THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
  ) OR EXISTS (
    SELECT 1
    FROM public.order_items oi
    LEFT JOIN LATERAL (
      SELECT e.event_type
      FROM public.order_kitchen_events e
      WHERE e.order_item_id = oi.id
        AND e.restaurant_id = oi.restaurant_id
      ORDER BY e.event_sequence DESC
      LIMIT 1
    ) latest ON true
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
      AND latest.event_type IS DISTINCT FROM 'served'
  ) THEN
    RETURN;
  END IF;

  SELECT COALESCE(pg_catalog.sum(p.amount), 0)::numeric(14,2)
  INTO v_paid_total
  FROM public.order_payments p
  WHERE p.order_id = v_order.id
    AND p.restaurant_id = v_order.restaurant_id
    AND p.payment_status = 'completed'::public.payment_status;

  IF v_paid_total < v_order.total_amount THEN
    RETURN;
  END IF;

  UPDATE public.orders
  SET order_status = 'completed'::public.order_status,
      completed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_order.id
    AND restaurant_id = v_order.restaurant_id
    AND order_status = 'ready'::public.order_status;
END;
$function$;

CREATE OR REPLACE FUNCTION private.auto_complete_paid_served_order_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.try_complete_paid_served_order(NEW.order_id, NEW.restaurant_id);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_auto_complete_after_payment ON public.order_payments;
CREATE TRIGGER trg_auto_complete_after_payment
  AFTER UPDATE OF payment_status ON public.order_payments
  FOR EACH ROW
  WHEN (NEW.payment_status = 'completed' AND OLD.payment_status IS DISTINCT FROM NEW.payment_status)
  EXECUTE FUNCTION private.auto_complete_paid_served_order_trigger();

DROP TRIGGER IF EXISTS trg_auto_complete_after_item_served ON public.order_kitchen_events;
CREATE TRIGGER trg_auto_complete_after_item_served
  AFTER INSERT ON public.order_kitchen_events
  FOR EACH ROW
  WHEN (NEW.event_type = 'served')
  EXECUTE FUNCTION private.auto_complete_paid_served_order_trigger();

CREATE OR REPLACE FUNCTION public.complete_order(p_order_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_paid_total numeric(14,2);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'order.complete') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.order_status = 'completed'::public.order_status THEN
    RETURN v_order.id;
  END IF;
  IF v_order.order_status <> 'ready'::public.order_status THEN
    RAISE EXCEPTION 'Only ready orders can be completed';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
  ) OR EXISTS (
    SELECT 1
    FROM public.order_items oi
    LEFT JOIN LATERAL (
      SELECT e.event_type
      FROM public.order_kitchen_events e
      WHERE e.order_item_id = oi.id
        AND e.restaurant_id = oi.restaurant_id
      ORDER BY e.event_sequence DESC
      LIMIT 1
    ) latest ON true
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
      AND latest.event_type IS DISTINCT FROM 'served'
  ) THEN
    RAISE EXCEPTION 'All order items must be served before completing the order';
  END IF;

  SELECT COALESCE(pg_catalog.sum(p.amount), 0)::numeric(14,2)
  INTO v_paid_total
  FROM public.order_payments p
  WHERE p.order_id = v_order.id
    AND p.restaurant_id = v_order.restaurant_id
    AND p.payment_status = 'completed'::public.payment_status;
  IF v_paid_total < v_order.total_amount THEN
    RAISE EXCEPTION 'Order is not fully paid. Outstanding balance: %',
      pg_catalog.greatest(v_order.total_amount - v_paid_total, 0);
  END IF;

  UPDATE public.orders
  SET order_status = 'completed'::public.order_status,
      completed_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE id = v_order.id
    AND restaurant_id = v_order.restaurant_id;
  RETURN v_order.id;
END;
$function$;
