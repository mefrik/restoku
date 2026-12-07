ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS kitchen_batch_number integer NOT NULL DEFAULT 1 CHECK (kitchen_batch_number > 0);

CREATE OR REPLACE FUNCTION public.append_items_to_unpaid_dine_in_order(
  p_order_id uuid,
  p_items jsonb,
  p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_temp_order public.orders%ROWTYPE;
  v_temp_id uuid;
  v_new_ids uuid[];
  v_new_batch integer;
  v_hash text;
  v_saved public.order_item_append_requests%ROWTYPE;
  v_subtotal numeric(14,2);
  v_discount numeric(14,2);
  v_tax numeric(14,2);
  v_tax_base numeric(14,2);
  v_service numeric(14,2);
  v_total numeric(14,2);
  v_rounding integer;
  v_service_config public.restaurant_service_charges%ROWTYPE;
  v_component record;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_order_id IS NULL OR p_idempotency_key IS NULL OR p_items IS NULL
     OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order, idempotency key, and at least one item are required';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_order_id::text || ':' || p_idempotency_key::text, 31)
  );

  SELECT o.* INTO v_order FROM public.orders o WHERE o.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT private.has_restaurant_permission(v_order.restaurant_id, 'order.update') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF v_order.service_type <> 'dine_in'::public.order_service_type THEN
    RAISE EXCEPTION 'Additional items can only be added to dine-in orders';
  END IF;
  IF v_order.order_status IN ('completed'::public.order_status, 'cancelled'::public.order_status) THEN
    RAISE EXCEPTION 'This order can no longer be changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_payments p
    WHERE p.order_id = v_order.id AND p.restaurant_id = v_order.restaurant_id
      AND p.payment_status = 'completed'
  ) THEN
    RAISE EXCEPTION 'Additional items are only allowed before the first payment';
  END IF;

  v_hash := pg_catalog.md5(p_items::text);
  SELECT r.* INTO v_saved FROM public.order_item_append_requests r
  WHERE r.restaurant_id = v_order.restaurant_id AND r.order_id = v_order.id
    AND r.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_saved.request_hash <> v_hash THEN RAISE EXCEPTION 'Idempotency key was reused with different items'; END IF;
    RETURN v_order.id;
  END IF;

  v_temp_id := public.create_order(
    v_order.restaurant_id,
    v_order.service_type,
    p_items,
    pg_catalog.gen_random_uuid(),
    v_order.table_id,
    v_order.customer_name,
    v_order.customer_phone,
    NULL,
    NULL,
    NULL
  );
  SELECT o.* INTO STRICT v_temp_order FROM public.orders o WHERE o.id = v_temp_id FOR UPDATE;

  UPDATE public.order_items SET order_id = v_order.id
  WHERE order_id = v_temp_id AND restaurant_id = v_order.restaurant_id;

  SELECT COALESCE(MAX(oi.kitchen_batch_number), 0) + 1 INTO v_new_batch
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id AND oi.restaurant_id = v_order.restaurant_id;

  UPDATE public.order_items SET kitchen_batch_number = v_new_batch
  WHERE order_id = v_order.id AND restaurant_id = v_order.restaurant_id
    AND created_at >= v_temp_order.created_at;

  SELECT pg_catalog.array_agg(oi.id) INTO v_new_ids FROM public.order_items oi
  WHERE oi.order_id = v_order.id AND oi.restaurant_id = v_order.restaurant_id
    AND oi.created_at >= v_temp_order.created_at;

  IF v_new_ids IS NULL OR pg_catalog.cardinality(v_new_ids) = 0 THEN
    RAISE EXCEPTION 'No new items were added';
  END IF;

  INSERT INTO public.order_kitchen_events(restaurant_id, order_id, order_item_id, kitchen_station_id, event_type, notes, created_by)
  SELECT oi.restaurant_id, oi.order_id, oi.id, oi.kitchen_station_id, 'queued', 'Tambahan item untuk order ' || v_order.order_number, auth.uid()
  FROM public.order_items oi WHERE oi.id = ANY(v_new_ids)
    AND oi.restaurant_id = v_order.restaurant_id;

  FOR v_component IN
    SELECT x.inventory_item_id, pg_catalog.sum(x.qty) AS qty,
      CASE WHEN pg_catalog.sum(x.qty) = 0 THEN 0 ELSE pg_catalog.sum(x.qty * x.unit_cost) / pg_catalog.sum(x.qty) END AS unit_cost
    FROM (
      SELECT rc.inventory_item_id, rc.quantity_per_order * oi.quantity AS qty, rc.unit_cost
      FROM public.order_items oi JOIN public.order_item_recipe_components rc
        ON rc.order_item_id = oi.id AND rc.restaurant_id = oi.restaurant_id
      WHERE oi.id = ANY(v_new_ids) AND oi.restaurant_id = v_order.restaurant_id AND rc.inventory_item_id IS NOT NULL
      UNION ALL
      SELECT pk.inventory_item_id, pk.quantity * oi.quantity, pk.unit_cost
      FROM public.order_items oi JOIN public.order_item_packaging pk
        ON pk.order_item_id = oi.id AND pk.restaurant_id = oi.restaurant_id
      WHERE oi.id = ANY(v_new_ids) AND oi.restaurant_id = v_order.restaurant_id AND pk.inventory_item_id IS NOT NULL
    ) x GROUP BY x.inventory_item_id ORDER BY x.inventory_item_id
  LOOP
    IF v_component.qty > 0 THEN
      INSERT INTO public.inventory_stock_movements(
        restaurant_id, inventory_item_id, movement_type, quantity_change, unit_cost, total_cost,
        reference_type, reference_id, notes, performed_by
      )
      SELECT v_order.restaurant_id, v_component.inventory_item_id, 'sale', -v_component.qty,
        v_component.unit_cost, v_component.qty * v_component.unit_cost, 'order', v_order.id,
        'Consumption for added items on order ' || v_order.order_number, auth.uid()
      WHERE EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.id = v_component.inventory_item_id
        AND i.restaurant_id = v_order.restaurant_id AND i.is_stock_tracked = true);
    END IF;
  END LOOP;

  v_subtotal := v_order.subtotal + v_temp_order.subtotal;
  v_discount := LEAST(v_order.discount_amount, v_subtotal);
  v_tax_base := GREATEST(v_subtotal - v_discount, 0);
  v_tax := v_tax_base * COALESCE(v_order.tax_rate_snapshot, 0) / 100;
  SELECT sc.* INTO v_service_config FROM public.restaurant_service_charges sc
  WHERE sc.restaurant_id = v_order.restaurant_id AND sc.is_active AND sc.is_default LIMIT 1;
  IF FOUND THEN
    v_service := CASE WHEN v_service_config.charge_type = 'percentage'
      THEN v_tax_base * v_service_config.charge_value / 100 ELSE v_service_config.charge_value END;
  ELSE v_service := 0; END IF;
  SELECT GREATEST(COALESCE(s.rounding_increment, 1), 1) INTO v_rounding
  FROM public.restaurant_settings s WHERE s.restaurant_id = v_order.restaurant_id;
  v_rounding := COALESCE(v_rounding, 1);
  v_total := pg_catalog.round((v_tax_base + v_tax + v_service) / v_rounding) * v_rounding;

  UPDATE public.orders SET subtotal = v_subtotal, discount_amount = v_discount,
    tax_amount = v_tax, service_charge = v_service, service_charge_snapshot = v_service,
    total_amount = v_total, updated_at = pg_catalog.now()
  WHERE id = v_order.id AND restaurant_id = v_order.restaurant_id;

  INSERT INTO public.order_item_append_requests(restaurant_id, order_id, idempotency_key, request_hash)
  VALUES (v_order.restaurant_id, v_order.id, p_idempotency_key, v_hash);
  DELETE FROM public.orders WHERE id = v_temp_id AND restaurant_id = v_order.restaurant_id;
  RETURN v_order.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.append_items_to_unpaid_dine_in_order(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.append_items_to_unpaid_dine_in_order(uuid, jsonb, uuid) TO authenticated;


CREATE OR REPLACE VIEW public.v_kitchen_display AS
 SELECT o.restaurant_id,
    o.id AS order_id,
    o.order_number,
    o.order_status,
    o.service_type,
    o.table_name,
    o.created_at AS order_created_at,
    oi.id AS order_item_id,
    oi.menu_item_name,
    oi.quantity,
    oi.notes AS item_notes,
    oi.kitchen_station_id,
    COALESCE(oi.kitchen_station_name, ks.name) AS kitchen_station_name,
    latest.event_type AS latest_kitchen_status,
    latest.created_at AS status_updated_at,
    oi.kitchen_batch_number,
    oi.created_at AS item_created_at
   FROM public.orders o
     JOIN public.order_items oi ON oi.order_id = o.id AND oi.restaurant_id = o.restaurant_id
     LEFT JOIN public.kitchen_stations ks ON ks.id = oi.kitchen_station_id AND ks.restaurant_id = oi.restaurant_id
     LEFT JOIN LATERAL ( SELECT e.event_type,
            e.created_at
           FROM public.order_kitchen_events e
          WHERE e.order_item_id = oi.id AND e.restaurant_id = oi.restaurant_id
          ORDER BY e.event_sequence DESC
         LIMIT 1) latest ON true
  WHERE o.order_status = ANY (ARRAY['pending'::public.order_status, 'confirmed'::public.order_status, 'preparing'::public.order_status, 'ready'::public.order_status])
    AND private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'::text);