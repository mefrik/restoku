-- Enforce the category boundary in the order RPC as well as in the UI.
DO $block$
DECLARE
  v_signature regprocedure := to_regprocedure(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'
  );
  v_definition text;
  v_updated text;
BEGIN
  IF v_signature IS NULL THEN
    RETURN;
  END IF;

  v_definition := pg_get_functiondef(v_signature);
  v_updated := replace(
    v_definition,
    'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=p_restaurant_id AND ag.is_active',
    'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=p_restaurant_id AND ag.is_active AND (ag.category_id IS NULL OR ag.category_id IS NOT DISTINCT FROM v_menu.category_id)'
  );
  v_updated := replace(
    v_updated,
    'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=ma.restaurant_id',
    'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=ma.restaurant_id AND EXISTS (SELECT 1 FROM public.menu_addon_groups category_group WHERE category_group.id=mag.addon_group_id AND (category_group.category_id IS NULL OR category_group.category_id IS NOT DISTINCT FROM v_menu.category_id))'
  );

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add category validation to create_order';
  END IF;

  EXECUTE v_updated;
END;
$block$;
