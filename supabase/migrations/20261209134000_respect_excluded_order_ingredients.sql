DO $migration$
DECLARE
  v_signature regprocedure := 'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure;
  v_definition text;
  v_original text := 'HAVING SUM(parts.quantity)>0';
  v_replacement text := $replacement$HAVING SUM(parts.quantity)>0
       AND NOT EXISTS (
         SELECT 1
         FROM pg_catalog.jsonb_array_elements_text(
           COALESCE(v_item->'excluded_inventory_item_ids','[]'::jsonb)
         ) excluded_item
         WHERE excluded_item.value::uuid = parts.inventory_item_id
       )$replacement$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(v_signature) INTO v_definition;
  IF pg_catalog.strpos(v_definition, 'excluded_inventory_item_ids') = 0 THEN
    IF pg_catalog.strpos(v_definition, v_original) = 0 THEN
      RAISE EXCEPTION 'Could not find the recipe snapshot filter in create_order';
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_original, v_replacement);
    EXECUTE v_definition;
  END IF;
END;
$migration$;
