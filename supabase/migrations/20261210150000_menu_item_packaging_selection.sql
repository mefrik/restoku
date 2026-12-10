-- NULL keeps category defaults; an explicit array lets a menu choose a subset,
-- including an empty array for a menu that has no takeaway packaging.
ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS packaging_selection_ids uuid[];

COMMENT ON COLUMN public.menu_items.packaging_selection_ids IS
  'NULL inherits the category takeaway packaging defaults; an array explicitly selects category packaging component IDs for this menu.';

CREATE OR REPLACE FUNCTION public.get_takeaway_packaging(p_restaurant_id uuid)
RETURNS TABLE(menu_item_id uuid, inventory_item_id uuid, packaging_name text, quantity numeric, unit_price numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id, 'order.create') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  RETURN QUERY
  SELECT mi.id, pc.inventory_item_id, ii.name, pc.quantity, pc.unit_price
  FROM public.menu_items mi
  JOIN public.menu_category_packaging_components pc
    ON pc.category_id = mi.category_id AND pc.restaurant_id = mi.restaurant_id
  JOIN public.inventory_items ii
    ON ii.id = pc.inventory_item_id AND ii.restaurant_id = pc.restaurant_id
  WHERE mi.restaurant_id = p_restaurant_id
    AND mi.is_active
    AND pc.service_type = 'takeaway'::public.menu_service_type
    AND pc.is_default AND NOT pc.is_optional
    AND (mi.packaging_selection_ids IS NULL OR pc.id = ANY(mi.packaging_selection_ids))
  ORDER BY mi.id, pc.sort_order, ii.name;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_takeaway_packaging(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_takeaway_packaging(uuid) TO authenticated;

-- Apply the same per-menu choice to the order RPC's stock snapshot and bill.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;

  v_updated := replace(
    v_definition,
    'pc.category_id=v_menu.category_id',
    'pc.category_id=v_menu.category_id AND (v_menu.packaging_selection_ids IS NULL OR pc.id = ANY(v_menu.packaging_selection_ids))'
  );
  v_updated := replace(
    v_updated,
    'pc.category_id = v_menu.category_id',
    'pc.category_id = v_menu.category_id AND (v_menu.packaging_selection_ids IS NULL OR pc.id = ANY(v_menu.packaging_selection_ids))'
  );

  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not connect per-menu packaging selections to create_order';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
