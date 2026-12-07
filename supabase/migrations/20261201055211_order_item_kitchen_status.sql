CREATE OR REPLACE FUNCTION public.get_order_item_kitchen_statuses(p_order_id uuid)
RETURNS TABLE (
  order_item_id uuid,
  event_type text,
  status_updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_restaurant_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT o.restaurant_id INTO v_restaurant_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF NOT private.has_restaurant_permission(v_restaurant_id, 'order.view') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  RETURN QUERY
  SELECT latest.order_item_id, latest.event_type, latest.created_at
  FROM (
    SELECT DISTINCT ON (e.order_item_id)
      e.order_item_id,
      e.event_type,
      e.created_at
    FROM public.order_kitchen_events e
    WHERE e.order_id = p_order_id
      AND e.restaurant_id = v_restaurant_id
      AND e.order_item_id IS NOT NULL
    ORDER BY e.order_item_id, e.event_sequence DESC
  ) AS latest;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_order_item_kitchen_statuses(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_item_kitchen_statuses(uuid) TO authenticated;