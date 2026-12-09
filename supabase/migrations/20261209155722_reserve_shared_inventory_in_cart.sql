DROP FUNCTION public.get_order_menu_stock_capacity(uuid,uuid,uuid,uuid[],uuid[]);

CREATE OR REPLACE FUNCTION public.get_order_menu_stock_capacity(
  p_restaurant_id uuid,
  p_menu_item_id uuid,
  p_variant_id uuid DEFAULT NULL,
  p_addon_ids uuid[] DEFAULT '{}'::uuid[],
  p_excluded_inventory_ids uuid[] DEFAULT '{}'::uuid[],
  p_reserved_items jsonb DEFAULT '[]'::jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_capacity numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id,'order.create') THEN RAISE EXCEPTION 'Permission denied'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.menu_items m WHERE m.id=p_menu_item_id AND m.restaurant_id=p_restaurant_id) THEN RAISE EXCEPTION 'Menu item not found'; END IF;
  IF p_variant_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.menu_variants v WHERE v.id=p_variant_id AND v.menu_item_id=p_menu_item_id AND v.restaurant_id=p_restaurant_id AND v.is_active) THEN RAISE EXCEPTION 'Variant is invalid'; END IF;
  IF p_reserved_items IS NULL OR pg_catalog.jsonb_typeof(p_reserved_items)<>'array' THEN RAISE EXCEPTION 'Reserved items must be an array'; END IF;

  WITH reserved_lines AS (
    SELECT (x.value->>'menu_item_id')::uuid AS menu_item_id,
      NULLIF(x.value->>'variant_id','')::uuid AS variant_id,
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(x.value->'addon_ids','[]'::jsonb))::uuid),'{}'::uuid[]) AS addon_ids,
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(x.value->'excluded_inventory_ids','[]'::jsonb))::uuid),'{}'::uuid[]) AS excluded_ids,
      GREATEST(0,COALESCE((x.value->>'quantity')::numeric,0)) AS quantity
    FROM pg_catalog.jsonb_array_elements(p_reserved_items) x(value)
    WHERE (x.value->>'menu_item_id') IS NOT NULL AND (x.value->>'quantity') IS NOT NULL
  ), reserved_requirements AS (
    SELECT c.inventory_item_id,c.quantity*rl.quantity AS quantity
    FROM reserved_lines rl
    JOIN public.menu_item_recipes r ON r.restaurant_id=p_restaurant_id AND r.menu_item_id=rl.menu_item_id AND r.is_default AND r.is_active
    JOIN public.menu_recipe_components c ON c.restaurant_id=r.restaurant_id AND c.recipe_id=r.id
    WHERE NOT (c.inventory_item_id=ANY(rl.excluded_ids))
    UNION ALL
    SELECT c.inventory_item_id,c.quantity_change*rl.quantity
    FROM reserved_lines rl JOIN public.menu_variants v ON v.id=rl.variant_id AND v.restaurant_id=p_restaurant_id AND v.menu_item_id=rl.menu_item_id AND v.is_active
    JOIN public.menu_variant_recipe_components c ON c.restaurant_id=v.restaurant_id AND c.menu_variant_id=v.id
    WHERE NOT (c.inventory_item_id=ANY(rl.excluded_ids))
    UNION ALL
    SELECT c.inventory_item_id,c.quantity*rl.quantity
    FROM reserved_lines rl
    JOIN public.menu_item_addon_groups mig ON mig.restaurant_id=p_restaurant_id AND mig.menu_item_id=rl.menu_item_id
    JOIN public.menu_addons a ON a.id=ANY(rl.addon_ids) AND a.addon_group_id=mig.addon_group_id AND a.restaurant_id=mig.restaurant_id AND a.is_active
    JOIN public.menu_addon_recipe_components c ON c.menu_addon_id=a.id AND c.restaurant_id=a.restaurant_id
    WHERE NOT (c.inventory_item_id=ANY(rl.excluded_ids))
  ), reserved_totals AS (
    SELECT inventory_item_id,GREATEST(0,SUM(quantity)) AS quantity FROM reserved_requirements GROUP BY inventory_item_id
  ), requirements AS (
    SELECT c.inventory_item_id,c.quantity
    FROM public.menu_item_recipes r
    JOIN public.menu_recipe_components c ON c.recipe_id=r.id AND c.restaurant_id=r.restaurant_id
    WHERE r.restaurant_id=p_restaurant_id AND r.menu_item_id=p_menu_item_id AND r.is_default AND r.is_active
      AND NOT (c.inventory_item_id=ANY(COALESCE(p_excluded_inventory_ids,'{}'::uuid[])))
    UNION ALL
    SELECT c.inventory_item_id,c.quantity_change
    FROM public.menu_variant_recipe_components c
    WHERE p_variant_id IS NOT NULL AND c.restaurant_id=p_restaurant_id AND c.menu_variant_id=p_variant_id
      AND NOT (c.inventory_item_id=ANY(COALESCE(p_excluded_inventory_ids,'{}'::uuid[])))
    UNION ALL
    SELECT c.inventory_item_id,c.quantity
    FROM public.menu_addon_recipe_components c
    JOIN public.menu_addons a ON a.id=c.menu_addon_id AND a.restaurant_id=c.restaurant_id AND a.is_active
    JOIN public.menu_item_addon_groups mig ON mig.restaurant_id=c.restaurant_id AND mig.menu_item_id=p_menu_item_id AND mig.addon_group_id=a.addon_group_id
    WHERE c.restaurant_id=p_restaurant_id AND a.id=ANY(COALESCE(p_addon_ids,'{}'::uuid[]))
      AND NOT (c.inventory_item_id=ANY(COALESCE(p_excluded_inventory_ids,'{}'::uuid[])))
  ), totals AS (
    SELECT inventory_item_id,GREATEST(0,SUM(quantity)) AS quantity FROM requirements GROUP BY inventory_item_id HAVING SUM(quantity)>0
  ), capacities AS (
    SELECT CASE
      WHEN i.id IS NULL OR NOT i.is_active THEN 0::numeric
      WHEN NOT i.is_stock_tracked THEN 999999::numeric
      ELSE FLOOR(GREATEST(0,COALESCE(b.quantity_on_hand,0)-COALESCE(rt.quantity,0))/NULLIF(t.quantity,0))
    END AS quantity
    FROM totals t
    LEFT JOIN public.inventory_items i ON i.id=t.inventory_item_id AND i.restaurant_id=p_restaurant_id
    LEFT JOIN public.inventory_stock_balances b ON b.inventory_item_id=i.id AND b.restaurant_id=p_restaurant_id
    LEFT JOIN reserved_totals rt ON rt.inventory_item_id=i.id
  )
  SELECT COALESCE(LEAST(999999::numeric,MIN(quantity)),999999::numeric) INTO v_capacity FROM capacities;
  RETURN GREATEST(0,FLOOR(v_capacity))::integer;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_order_menu_stock_capacity(uuid,uuid,uuid,uuid[],uuid[],jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_menu_stock_capacity(uuid,uuid,uuid,uuid[],uuid[],jsonb) TO authenticated;
