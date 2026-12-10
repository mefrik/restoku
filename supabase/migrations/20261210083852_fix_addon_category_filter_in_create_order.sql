DO $block$
DECLARE
  v_signature regprocedure := to_regprocedure(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'
  );
  v_definition text;
  v_updated text;
  v_broken text := 'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=ma.restaurant_id AND (mag.category_id IS NULL OR mag.category_id IS NOT DISTINCT FROM v_menu.category_id)';
  v_fixed text := 'AND mag.menu_item_id=v_menu.id AND mag.restaurant_id=ma.restaurant_id AND EXISTS (SELECT 1 FROM public.menu_addon_groups category_group WHERE category_group.id=mag.addon_group_id AND (category_group.category_id IS NULL OR category_group.category_id IS NOT DISTINCT FROM v_menu.category_id))';
BEGIN
  IF v_signature IS NULL THEN
    RAISE EXCEPTION 'Expected public.create_order RPC was not found';
  END IF;

  v_definition := pg_catalog.pg_get_functiondef(v_signature);
  IF pg_catalog.strpos(v_definition, v_broken) > 0 THEN
    v_updated := pg_catalog.replace(v_definition, v_broken, v_fixed);
    EXECUTE v_updated;
  ELSIF pg_catalog.strpos(v_definition, v_fixed) = 0 THEN
    RAISE EXCEPTION 'The expected add-on category filter was not found; create_order was left unchanged';
  END IF;
END;
$block$;
