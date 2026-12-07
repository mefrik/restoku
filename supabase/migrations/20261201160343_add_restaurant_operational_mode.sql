ALTER TABLE public.restaurant_settings
  ADD COLUMN operational_mode text NOT NULL DEFAULT 'modern'
  CHECK (operational_mode IN ('modern', 'conventional'));

CREATE OR REPLACE FUNCTION public.get_restaurant_operational_mode(p_restaurant_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_mode text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    private.has_restaurant_permission(p_restaurant_id, 'settings.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'report.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'order.create')
    OR private.has_restaurant_permission(p_restaurant_id, 'order.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'kitchen.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'menu.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'table.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'qr.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'inventory.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'inventory.stock.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'inventory.purchase.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'employee.manage')
    OR private.has_restaurant_permission(p_restaurant_id, 'team.manage')
    OR private.has_restaurant_permission(p_restaurant_id, 'role.manage')
    OR private.has_restaurant_permission(p_restaurant_id, 'employee.invite')
    OR private.has_restaurant_permission(p_restaurant_id, 'tax.view')
    OR private.has_restaurant_permission(p_restaurant_id, 'service_charge.view')
  ) THEN
    RAISE EXCEPTION 'Restaurant access denied';
  END IF;

  SELECT rs.operational_mode
  INTO v_mode
  FROM public.restaurant_settings AS rs
  WHERE rs.restaurant_id = p_restaurant_id;

  RETURN COALESCE(v_mode, 'modern');
END;
$function$;

REVOKE ALL ON FUNCTION public.get_restaurant_operational_mode(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_restaurant_operational_mode(uuid) TO authenticated;
