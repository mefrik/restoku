ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS service_order_number text;

WITH numbered_orders AS (
  SELECT
    o.id,
    CASE WHEN o.service_type::text = 'takeaway' THEN 'TA' ELSE 'DI' END
      || '-'
      || pg_catalog.lpad(
        pg_catalog.row_number() OVER (
          PARTITION BY o.restaurant_id, o.business_date,
            CASE WHEN o.service_type::text = 'takeaway' THEN 'TA' ELSE 'DI' END
          ORDER BY o.created_at, o.id
        )::text,
        3,
        '0'
      ) AS service_order_number
  FROM public.orders o
)
UPDATE public.orders o
SET service_order_number = numbered_orders.service_order_number
FROM numbered_orders
WHERE o.id = numbered_orders.id
  AND o.service_order_number IS NULL;

ALTER TABLE public.orders
  ALTER COLUMN service_order_number SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_restaurant_business_service_number_uidx
  ON public.orders (restaurant_id, business_date, service_order_number);

CREATE OR REPLACE FUNCTION private.assign_daily_order_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_timezone text;
  v_local_now timestamp without time zone;
  v_business_date date;
  v_user_code text;
  v_daily_count bigint;
  v_service_prefix text;
  v_service_daily_count bigint;
BEGIN
  SELECT COALESCE(NULLIF(rs.timezone, ''), 'Asia/Jakarta')
  INTO v_timezone
  FROM public.restaurant_settings rs
  WHERE rs.restaurant_id = NEW.restaurant_id;
  v_timezone := COALESCE(v_timezone, 'Asia/Jakarta');

  v_local_now := pg_catalog.now() AT TIME ZONE v_timezone;
  v_business_date := COALESCE(NEW.business_date, v_local_now::date);
  NEW.business_date := v_business_date;

  v_user_code := CASE
    WHEN NEW.created_by IS NULL THEN 'SYSTEM'
    ELSE pg_catalog.upper(pg_catalog.left(pg_catalog.replace(NEW.created_by::text, '-', ''), 8))
  END;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.restaurant_id::text || ':' || COALESCE(NEW.created_by::text, 'SYSTEM') || ':' || v_business_date::text, 741928)
  );

  SELECT pg_catalog.count(*) + 1
  INTO v_daily_count
  FROM public.orders o
  WHERE o.restaurant_id = NEW.restaurant_id
    AND o.business_date = v_business_date
    AND o.created_by IS NOT DISTINCT FROM NEW.created_by;

  NEW.order_number := 'ORD-' || pg_catalog.to_char(v_local_now, 'YYYYMMDDHH24MISS')
    || '-' || v_user_code || '-' || pg_catalog.lpad(v_daily_count::text, 3, '0');

  v_service_prefix := CASE
    WHEN NEW.service_type::text = 'takeaway' THEN 'TA'
    ELSE 'DI'
  END;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.restaurant_id::text || ':' || v_business_date::text || ':' || v_service_prefix, 741930)
  );

  SELECT pg_catalog.count(*) + 1
  INTO v_service_daily_count
  FROM public.orders o
  WHERE o.restaurant_id = NEW.restaurant_id
    AND o.business_date = v_business_date
    AND CASE WHEN o.service_type::text = 'takeaway' THEN 'TA' ELSE 'DI' END = v_service_prefix;

  NEW.service_order_number := v_service_prefix || '-'
    || pg_catalog.lpad(
      v_service_daily_count::text,
      CASE
        WHEN pg_catalog.length(v_service_daily_count::text) > 3
          THEN pg_catalog.length(v_service_daily_count::text)
        ELSE 3
      END,
      '0'
    );

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE VIEW public.v_kitchen_display AS
SELECT
  o.restaurant_id,
  o.id AS order_id,
  o.service_order_number AS order_number,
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

ALTER VIEW public.v_kitchen_display SET (security_invoker = true);
REVOKE ALL ON public.v_kitchen_display FROM anon;
GRANT SELECT ON public.v_kitchen_display TO authenticated;
