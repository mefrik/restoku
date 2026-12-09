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
    'WHERE mag.menu_item_id=v_menu.id AND mag.restaurant_id=p_restaurant_id AND ag.is_active',
    'WHERE mag.menu_item_id=v_menu.id AND mag.restaurant_id=p_restaurant_id AND ag.is_active AND (ag.category_id IS NULL OR ag.category_id IS NOT DISTINCT FROM v_menu.category_id)'
  );

  IF v_updated = v_definition THEN
    IF position('ag.category_id IS NOT DISTINCT FROM v_menu.category_id' in v_definition) = 0 THEN
      RAISE EXCEPTION 'Could not scope addon group requirements to menu category';
    END IF;
    RETURN;
  END IF;

  EXECUTE v_updated;
END;
$block$;
