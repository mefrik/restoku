CREATE OR REPLACE VIEW public.v_kitchen_display AS
SELECT
  o.restaurant_id,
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
JOIN public.order_items oi
  ON oi.order_id = o.id
 AND oi.restaurant_id = o.restaurant_id
LEFT JOIN public.kitchen_stations ks
  ON ks.id = oi.kitchen_station_id
 AND ks.restaurant_id = oi.restaurant_id
LEFT JOIN LATERAL (
  SELECT e.event_type, e.created_at
  FROM public.order_kitchen_events e
  WHERE e.order_item_id = oi.id
    AND e.restaurant_id = oi.restaurant_id
  ORDER BY e.event_sequence DESC
  LIMIT 1
) latest ON true
LEFT JOIN public.restaurant_settings rs
  ON rs.restaurant_id = o.restaurant_id
WHERE (
  o.order_status = ANY (ARRAY[
    'pending'::public.order_status,
    'confirmed'::public.order_status,
    'preparing'::public.order_status,
    'ready'::public.order_status
  ])
  OR (
    o.order_status = 'completed'::public.order_status
    AND o.completed_at >= (
      pg_catalog.date_trunc(
        'day',
        pg_catalog.now() AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Jakarta')
      ) AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Jakarta')
    )
  )
)
AND private.has_restaurant_permission(o.restaurant_id, 'kitchen.view'::text);
