ALTER TABLE public.menu_variants
  ADD COLUMN IF NOT EXISTS image_url text;

CREATE OR REPLACE FUNCTION public.get_order_menu_ingredients(
  p_restaurant_id uuid,
  p_menu_item_id uuid
)
RETURNS TABLE (inventory_item_id uuid, name text, menu_variant_id uuid, quantity_change numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT (
       private.has_restaurant_permission(p_restaurant_id, 'order.create')
       OR private.has_restaurant_permission(p_restaurant_id, 'menu.recipe.view')
     ) THEN
    RAISE EXCEPTION 'Not authorized to read recipe ingredients for this menu';
  END IF;
  RETURN QUERY
  SELECT rc.inventory_item_id, ii.name, NULL::uuid, rc.quantity
  FROM public.menu_item_recipes r
  JOIN public.menu_recipe_components rc ON rc.recipe_id = r.id AND rc.restaurant_id = r.restaurant_id
  JOIN public.inventory_items ii ON ii.id = rc.inventory_item_id AND ii.restaurant_id = rc.restaurant_id
  WHERE r.restaurant_id = p_restaurant_id AND r.menu_item_id = p_menu_item_id AND r.is_default AND r.is_active
  UNION ALL
  SELECT vrc.inventory_item_id, ii.name, vrc.menu_variant_id, vrc.quantity_change
  FROM public.menu_variant_recipe_components vrc
  JOIN public.menu_variants mv ON mv.id = vrc.menu_variant_id AND mv.restaurant_id = vrc.restaurant_id
  JOIN public.inventory_items ii ON ii.id = vrc.inventory_item_id AND ii.restaurant_id = vrc.restaurant_id
  WHERE vrc.restaurant_id = p_restaurant_id AND mv.menu_item_id = p_menu_item_id AND mv.is_active;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_order_menu_ingredients(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_menu_ingredients(uuid, uuid) TO authenticated;
