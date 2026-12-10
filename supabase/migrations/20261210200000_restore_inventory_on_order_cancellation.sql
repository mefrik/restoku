CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid, p_reason text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_reason text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_reason IS NULL OR pg_catalog.btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'Cancellation reason is required';
  END IF;

  SELECT o.* INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;

  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'order.cancel') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.order_status IN ('completed'::public.order_status, 'cancelled'::public.order_status) THEN
    RAISE EXCEPTION 'Completed or cancelled orders cannot be cancelled';
  END IF;

  SELECT cr.name INTO v_reason
  FROM public.restaurant_cancellation_reasons cr
  WHERE cr.restaurant_id = v_order.restaurant_id
    AND cr.is_active
    AND pg_catalog.lower(cr.name) = pg_catalog.lower(pg_catalog.btrim(p_reason))
  LIMIT 1;
  IF v_reason IS NULL THEN RAISE EXCEPTION 'Select an active cancellation reason'; END IF;

  -- Return every stock quantity consumed by the order, including appended rounds.
  -- These movements are recorded as stock-in and applied by the stock movement trigger.
  INSERT INTO public.inventory_stock_movements(
    restaurant_id, inventory_item_id, movement_type, quantity_change, unit_cost,
    total_cost, reference_type, reference_id, notes, performed_by
  )
  SELECT sm.restaurant_id, sm.inventory_item_id, 'return',
    pg_catalog.sum(pg_catalog.abs(sm.quantity_change)),
    CASE WHEN pg_catalog.sum(pg_catalog.abs(sm.quantity_change)) = 0 THEN 0
      ELSE pg_catalog.sum(COALESCE(sm.total_cost, pg_catalog.abs(sm.quantity_change) * sm.unit_cost))
        / pg_catalog.sum(pg_catalog.abs(sm.quantity_change)) END,
    pg_catalog.sum(COALESCE(sm.total_cost, pg_catalog.abs(sm.quantity_change) * sm.unit_cost)),
    'order_cancellation', v_order.id,
    'Stock returned from cancelled order ' || v_order.order_number, auth.uid()
  FROM public.inventory_stock_movements sm
  WHERE sm.restaurant_id = v_order.restaurant_id
    AND sm.reference_type = 'order'
    AND sm.reference_id = v_order.id
    AND sm.movement_type = 'sale'
    AND sm.quantity_change < 0
  GROUP BY sm.restaurant_id, sm.inventory_item_id
  HAVING pg_catalog.sum(pg_catalog.abs(sm.quantity_change)) > 0;

  UPDATE public.order_payments SET payment_status = 'cancelled', updated_at = pg_catalog.now()
  WHERE order_id = v_order.id AND restaurant_id = v_order.restaurant_id AND payment_status = 'pending';

  UPDATE public.orders
  SET order_status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = pg_catalog.now(),
      cancellation_reason = v_reason, updated_at = pg_catalog.now()
  WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id;
  RETURN v_order.id;
END;
$function$;
