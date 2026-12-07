-- Expose table occupancy without exposing another employee's order details.
CREATE OR REPLACE FUNCTION public.list_active_dining_table_occupancy(p_restaurant_id uuid)
RETURNS TABLE(table_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT private.has_restaurant_permission(p_restaurant_id, 'table.view') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  RETURN QUERY
  SELECT o.table_id
  FROM public.orders o
  WHERE o.restaurant_id = p_restaurant_id
    AND o.service_type = 'dine_in'::public.order_service_type
    AND o.order_status NOT IN ('completed', 'cancelled')
    AND o.table_id IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_active_dining_table_occupancy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_active_dining_table_occupancy(uuid) TO authenticated;
