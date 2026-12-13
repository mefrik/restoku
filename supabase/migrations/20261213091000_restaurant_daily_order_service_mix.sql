CREATE OR REPLACE FUNCTION public.get_restaurant_daily_order_mix(
  p_restaurant_id uuid,
  p_business_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.has_restaurant_permission(p_restaurant_id, 'report.view') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF p_restaurant_id IS NULL OR p_business_date IS NULL THEN
    RAISE EXCEPTION 'Restaurant and business date are required';
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'dine_in', COUNT(*) FILTER (WHERE o.service_type::text IN ('dine_in', 'dine_in_packaged')),
    'takeaway', COUNT(*) FILTER (WHERE o.service_type::text = 'takeaway'),
    'cancelled', COUNT(*) FILTER (WHERE o.order_status = 'cancelled'::public.order_status)
  )
  INTO v_result
  FROM public.orders o
  WHERE o.restaurant_id = p_restaurant_id
    AND o.business_date = p_business_date;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_restaurant_daily_order_mix(uuid, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_restaurant_daily_order_mix(uuid, date)
  TO authenticated;
