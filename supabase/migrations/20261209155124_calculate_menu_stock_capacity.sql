CREATE OR REPLACE FUNCTION public.get_order_menu_stock_capacity(
  p_restaurant_id uuid,
  p_menu_item_id uuid,
  p_variant_id uuid DEFAULT NULL,
  p_addon_ids uuid[] DEFAULT '{}'::uuid[],
  p_excluded_inventory_ids uuid[] DEFAULT '{}'::uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_capacity numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id,'order.create') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.menu_items m WHERE m.id=p_menu_item_id AND m.restaurant_id=p_restaurant_id) THEN
    RAISE EXCEPTION 'Menu item not found';
  END IF;

  WITH requirements AS (
    SELECT c.inventory_item_id,c.quantity AS quantity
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
    SELECT inventory_item_id,GREATEST(0,SUM(quantity)) AS quantity
    FROM requirements GROUP BY inventory_item_id HAVING SUM(quantity)>0
  ), capacities AS (
    SELECT CASE
      WHEN i.id IS NULL OR NOT i.is_active THEN 0::numeric
      WHEN NOT i.is_stock_tracked THEN 999999::numeric
      ELSE FLOOR(COALESCE(b.quantity_on_hand,0)/NULLIF(t.quantity,0))
    END AS quantity
    FROM totals t
    LEFT JOIN public.inventory_items i ON i.id=t.inventory_item_id AND i.restaurant_id=p_restaurant_id
    LEFT JOIN public.inventory_stock_balances b ON b.inventory_item_id=i.id AND b.restaurant_id=p_restaurant_id
  )
  SELECT COALESCE(LEAST(999999::numeric,MIN(quantity)),999999::numeric) INTO v_capacity FROM capacities;
  RETURN GREATEST(0,FLOOR(v_capacity))::integer;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_order_menu_stock_capacity(uuid,uuid,uuid,uuid[],uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_menu_stock_capacity(uuid,uuid,uuid,uuid[],uuid[]) TO authenticated;
