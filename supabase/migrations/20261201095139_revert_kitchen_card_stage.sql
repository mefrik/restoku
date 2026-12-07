ALTER TABLE public.order_kitchen_events
  DROP CONSTRAINT order_kitchen_events_event_type_check;

ALTER TABLE public.order_kitchen_events
  ADD CONSTRAINT order_kitchen_events_event_type_check
  CHECK (event_type = ANY (ARRAY['queued', 'accepted', 'started', 'ready', 'recalled', 'served', 'cancelled']));

CREATE OR REPLACE FUNCTION public.revert_order_kitchen_batch_to_stage(
  p_order_id uuid,
  p_batch_number integer,
  p_target_stage text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item RECORD;
  v_event_type text;
  v_item_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_target_stage NOT IN ('confirmed', 'preparing', 'ready') THEN
    RAISE EXCEPTION 'Invalid previous kitchen stage';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'kitchen.update') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF p_target_stage = 'ready' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = v_order.id
        AND oi.restaurant_id = v_order.restaurant_id
        AND oi.kitchen_batch_number = p_batch_number
    ) OR EXISTS (
      SELECT 1
      FROM public.order_items oi
      LEFT JOIN LATERAL (
        SELECT e.event_type FROM public.order_kitchen_events e
        WHERE e.order_item_id = oi.id AND e.restaurant_id = oi.restaurant_id
        ORDER BY e.event_sequence DESC LIMIT 1
      ) latest ON true
      WHERE oi.order_id = v_order.id
        AND oi.restaurant_id = v_order.restaurant_id
        AND oi.kitchen_batch_number = p_batch_number
        AND latest.event_type IS DISTINCT FROM 'served'
    ) THEN
      RAISE EXCEPTION 'Only served batches can be moved back to ready';
    END IF;
    v_event_type := 'ready';
  ELSIF p_target_stage = 'preparing' THEN
    IF v_order.order_status NOT IN ('ready'::public.order_status, 'completed'::public.order_status)
      AND NOT EXISTS (
        SELECT 1 FROM public.order_items oi
        JOIN LATERAL (
          SELECT e.event_type FROM public.order_kitchen_events e
          WHERE e.order_item_id = oi.id AND e.restaurant_id = oi.restaurant_id
          ORDER BY e.event_sequence DESC LIMIT 1
        ) latest ON true
        WHERE oi.order_id = v_order.id
          AND oi.restaurant_id = v_order.restaurant_id
          AND oi.kitchen_batch_number = p_batch_number
          AND latest.event_type = 'ready'
      ) THEN
      RAISE EXCEPTION 'Only ready batches can be moved back to preparation';
    END IF;
    v_event_type := 'started';
  ELSE
    IF v_order.order_status NOT IN ('preparing'::public.order_status, 'ready'::public.order_status, 'completed'::public.order_status)
      AND NOT EXISTS (
        SELECT 1 FROM public.order_items oi
        JOIN LATERAL (
          SELECT e.event_type FROM public.order_kitchen_events e
          WHERE e.order_item_id = oi.id AND e.restaurant_id = oi.restaurant_id
          ORDER BY e.event_sequence DESC LIMIT 1
        ) latest ON true
        WHERE oi.order_id = v_order.id
          AND oi.restaurant_id = v_order.restaurant_id
          AND oi.kitchen_batch_number = p_batch_number
          AND latest.event_type = 'started'
      ) THEN
      RAISE EXCEPTION 'Only preparing batches can be moved back to cooking queue';
    END IF;
    v_event_type := 'accepted';
  END IF;

  FOR v_item IN
    SELECT oi.id, oi.kitchen_station_id
    FROM public.order_items oi
    WHERE oi.order_id = v_order.id
      AND oi.restaurant_id = v_order.restaurant_id
      AND oi.kitchen_batch_number = p_batch_number
    ORDER BY oi.id
    FOR UPDATE
  LOOP
    INSERT INTO public.order_kitchen_events(
      restaurant_id, order_id, order_item_id, kitchen_station_id,
      event_type, notes, created_by
    ) VALUES (
      v_order.restaurant_id, v_order.id, v_item.id, v_item.kitchen_station_id,
      v_event_type,
      'Kartu dapur dikembalikan ke tahap ' || p_target_stage,
      auth.uid()
    );
    v_item_count := v_item_count + 1;
  END LOOP;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Kitchen batch not found';
  END IF;

  IF p_batch_number = 1 AND v_order.order_status <> 'completed'::public.order_status THEN
    UPDATE public.orders
    SET order_status = p_target_stage::public.order_status,
        updated_at = pg_catalog.now()
    WHERE id = v_order.id
      AND restaurant_id = v_order.restaurant_id;
  END IF;

  RETURN v_order.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.revert_order_kitchen_batch_to_stage(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revert_order_kitchen_batch_to_stage(uuid, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_order_kitchen_event(
  p_order_id uuid,
  p_order_item_id uuid,
  p_event_type text,
  p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_last_event TEXT;
  v_event_id UUID;
  v_station_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_event_type NOT IN ('accepted', 'started', 'ready', 'recalled', 'served') THEN
    RAISE EXCEPTION 'Unsupported kitchen event';
  END IF;

  SELECT o.* INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'kitchen.update') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.order_status NOT IN ('preparing'::public.order_status, 'ready'::public.order_status, 'completed'::public.order_status) THEN
    RAISE EXCEPTION 'Kitchen tickets can only be updated while the order is preparing, ready, or completed';
  END IF;

  SELECT oi.* INTO v_item FROM public.order_items oi
  WHERE oi.id = p_order_item_id AND oi.order_id = p_order_id
    AND oi.restaurant_id = v_order.restaurant_id
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order item not found'; END IF;
  v_station_id := v_item.kitchen_station_id;

  SELECT e.event_type INTO v_last_event FROM public.order_kitchen_events e
  WHERE e.order_item_id = v_item.id AND e.restaurant_id = v_order.restaurant_id
  ORDER BY e.event_sequence DESC LIMIT 1;

  IF p_event_type = 'accepted' AND COALESCE(v_last_event, 'queued') <> 'queued' THEN
    RAISE EXCEPTION 'Only queued tickets can be accepted';
  ELSIF p_event_type = 'started' AND COALESCE(v_last_event, '') NOT IN ('accepted', 'recalled') THEN
    RAISE EXCEPTION 'Only accepted tickets can be started';
  ELSIF p_event_type = 'ready' AND v_last_event <> 'started' THEN
    RAISE EXCEPTION 'Only started tickets can be marked ready';
  ELSIF p_event_type = 'recalled' AND v_last_event <> 'ready' THEN
    RAISE EXCEPTION 'Only ready tickets can be recalled';
  ELSIF p_event_type = 'served'
    AND COALESCE(v_last_event, CASE WHEN v_order.order_status IN ('ready'::public.order_status, 'completed'::public.order_status) THEN 'ready' ELSE '' END) <> 'ready' THEN
    RAISE EXCEPTION 'Only ready items can be marked as served';
  END IF;

  INSERT INTO public.order_kitchen_events(
    restaurant_id, order_id, order_item_id, kitchen_station_id, event_type, notes, created_by
  ) VALUES (
    v_order.restaurant_id, v_order.id, v_item.id, v_station_id, p_event_type, p_notes, auth.uid()
  ) RETURNING id INTO v_event_id;

  IF p_event_type = 'ready' AND NOT EXISTS (
    SELECT 1 FROM public.order_items oi
    WHERE oi.order_id = v_order.id AND oi.restaurant_id = v_order.restaurant_id
      AND oi.kitchen_station_id IS NOT NULL
      AND COALESCE((
        SELECT latest.event_type FROM public.order_kitchen_events latest
        WHERE latest.order_item_id = oi.id AND latest.restaurant_id = v_order.restaurant_id
        ORDER BY latest.event_sequence DESC LIMIT 1
      ), '') <> 'ready'
  ) THEN
    UPDATE public.orders SET order_status = 'ready', updated_at = pg_catalog.now()
    WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id AND order_status = 'preparing';
  END IF;

  IF p_event_type = 'recalled' AND v_order.order_status = 'ready' THEN
    UPDATE public.orders SET order_status = 'preparing', updated_at = pg_catalog.now()
    WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id;
  END IF;
  RETURN v_event_id;
END;
$function$;
