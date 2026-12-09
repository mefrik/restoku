CREATE OR REPLACE FUNCTION private.refresh_menu_item_stock_availability(
  p_restaurant_id uuid,
  p_menu_item_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_variant_id uuid;
  v_has_configuration boolean := false;
  v_available boolean := false;
  v_shortage boolean;
BEGIN
  IF p_restaurant_id IS NULL OR p_menu_item_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.menu_item_recipes r
    JOIN public.menu_recipe_components c ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
    WHERE r.restaurant_id = p_restaurant_id AND r.menu_item_id = p_menu_item_id
      AND r.is_active = TRUE AND r.is_default = TRUE
  ) AND NOT EXISTS (
    SELECT 1 FROM public.menu_variants v
    JOIN public.menu_variant_recipe_components vc ON vc.menu_variant_id = v.id AND vc.restaurant_id = v.restaurant_id
    WHERE v.restaurant_id = p_restaurant_id AND v.menu_item_id = p_menu_item_id
      AND v.is_active = TRUE
  ) THEN
    UPDATE public.menu_items SET is_available = TRUE
    WHERE restaurant_id = p_restaurant_id AND id = p_menu_item_id;
    RETURN;
  END IF;

  FOR v_variant_id IN
    SELECT v.id FROM public.menu_variants v
    WHERE v.restaurant_id = p_restaurant_id AND v.menu_item_id = p_menu_item_id AND v.is_active = TRUE
    UNION ALL
    SELECT NULL::uuid WHERE NOT EXISTS (
      SELECT 1 FROM public.menu_variants v
      WHERE v.restaurant_id = p_restaurant_id AND v.menu_item_id = p_menu_item_id AND v.is_active = TRUE
    )
  LOOP
    v_has_configuration := TRUE;
    SELECT EXISTS (
      WITH required AS (
        SELECT c.inventory_item_id, c.quantity AS quantity
        FROM public.menu_item_recipes r
        JOIN public.menu_recipe_components c ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
        WHERE r.restaurant_id = p_restaurant_id AND r.menu_item_id = p_menu_item_id
          AND r.is_active = TRUE AND r.is_default = TRUE
        UNION ALL
        SELECT vc.inventory_item_id, vc.quantity_change AS quantity
        FROM public.menu_variant_recipe_components vc
        WHERE v_variant_id IS NOT NULL AND vc.restaurant_id = p_restaurant_id AND vc.menu_variant_id = v_variant_id
      ), totals AS (
        SELECT inventory_item_id, GREATEST(0, SUM(quantity)) AS quantity
        FROM required GROUP BY inventory_item_id
      )
      SELECT 1 FROM totals t
      LEFT JOIN public.inventory_stock_balances b ON b.restaurant_id = p_restaurant_id AND b.inventory_item_id = t.inventory_item_id
      LEFT JOIN public.inventory_items i ON i.restaurant_id = p_restaurant_id AND i.id = t.inventory_item_id
      WHERE COALESCE(i.is_active, FALSE) = FALSE OR t.quantity > COALESCE(b.quantity_on_hand, 0)
    ) INTO v_shortage;

    IF NOT v_shortage THEN
      v_available := TRUE;
      EXIT;
    END IF;
  END LOOP;

  UPDATE public.menu_items
  SET is_available = CASE WHEN v_has_configuration THEN v_available ELSE TRUE END
  WHERE restaurant_id = p_restaurant_id AND id = p_menu_item_id;
END;
$function$;
