CREATE OR REPLACE FUNCTION public.get_restaurant_receipt_settings(p_restaurant_id uuid)
RETURNS TABLE (receipt_header text, receipt_footer text, receipt_image_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT rs.receipt_header, rs.receipt_footer, rs.receipt_image_url
  FROM public.restaurant_settings AS rs
  WHERE rs.restaurant_id = p_restaurant_id
    AND private.has_restaurant_permission(p_restaurant_id, 'order.view')
$function$;

REVOKE ALL ON FUNCTION public.get_restaurant_receipt_settings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_restaurant_receipt_settings(uuid) TO authenticated;
