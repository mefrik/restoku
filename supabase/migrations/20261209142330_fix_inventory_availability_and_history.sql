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
    SELECT 1
    FROM public.menu_item_recipes r
    JOIN public.menu_recipe_components c
      ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
    WHERE r.restaurant_id = p_restaurant_id
      AND r.menu_item_id = p_menu_item_id
      AND r.is_active = TRUE
      AND r.is_default = TRUE
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.menu_variants v
    JOIN public.menu_variant_recipe_components vc
      ON vc.menu_variant_id = v.id AND vc.restaurant_id = v.restaurant_id
    WHERE v.restaurant_id = p_restaurant_id
      AND v.menu_item_id = p_menu_item_id
      AND v.is_active = TRUE
  ) THEN
    UPDATE public.menu_items
    SET is_available = TRUE
    WHERE restaurant_id = p_restaurant_id AND id = p_menu_item_id;
    RETURN;
  END IF;

  FOR v_variant_id IN
    SELECT v.id
    FROM public.menu_variants v
    WHERE v.restaurant_id = p_restaurant_id
      AND v.menu_item_id = p_menu_item_id
      AND v.is_active = TRUE
    UNION ALL
    SELECT NULL::uuid
    WHERE NOT EXISTS (
      SELECT 1 FROM public.menu_variants v
      WHERE v.restaurant_id = p_restaurant_id
        AND v.menu_item_id = p_menu_item_id
        AND v.is_active = TRUE
    )
  LOOP
    v_has_configuration := TRUE;
    SELECT EXISTS (
      WITH required AS (
        SELECT c.inventory_item_id, c.quantity AS quantity
        FROM public.menu_item_recipes r
        JOIN public.menu_recipe_components c
          ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
        WHERE r.restaurant_id = p_restaurant_id
          AND r.menu_item_id = p_menu_item_id
          AND r.is_active = TRUE
          AND r.is_default = TRUE
        UNION ALL
        SELECT vc.inventory_item_id, vc.quantity_change AS quantity
        FROM public.menu_variant_recipe_components vc
        WHERE v_variant_id IS NOT NULL
          AND vc.restaurant_id = p_restaurant_id
          AND vc.menu_variant_id = v_variant_id
      ), totals AS (
        SELECT inventory_item_id, GREATEST(0, SUM(quantity)) AS quantity
        FROM required
        GROUP BY inventory_item_id
      )
      SELECT 1
      FROM totals t
      LEFT JOIN public.inventory_stock_balances b
        ON b.restaurant_id = p_restaurant_id
       AND b.inventory_item_id = t.inventory_item_id
      LEFT JOIN public.inventory_items i
        ON i.restaurant_id = p_restaurant_id
       AND i.id = t.inventory_item_id
      WHERE COALESCE(i.is_active, FALSE) = FALSE
         OR (COALESCE(i.is_stock_tracked, FALSE) AND t.quantity > COALESCE(b.quantity_on_hand, 0))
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

REVOKE ALL ON FUNCTION private.refresh_menu_item_stock_availability(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.refresh_menu_availability_from_inventory_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_menu record;
BEGIN
  FOR v_menu IN
    SELECT DISTINCT r.menu_item_id
    FROM public.menu_item_recipes r
    JOIN public.menu_recipe_components c
      ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
    WHERE c.restaurant_id = NEW.restaurant_id
      AND c.inventory_item_id = NEW.id
    UNION
    SELECT DISTINCT v.menu_item_id
    FROM public.menu_variants v
    JOIN public.menu_variant_recipe_components c
      ON c.menu_variant_id = v.id AND c.restaurant_id = v.restaurant_id
    WHERE c.restaurant_id = NEW.restaurant_id
      AND c.inventory_item_id = NEW.id
  LOOP
    PERFORM private.refresh_menu_item_stock_availability(NEW.restaurant_id, v_menu.menu_item_id);
  END LOOP;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.refresh_menu_availability_from_inventory_item() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS refresh_menu_availability_inventory_item ON public.inventory_items;
CREATE TRIGGER refresh_menu_availability_inventory_item
AFTER UPDATE OF is_active, is_stock_tracked ON public.inventory_items
FOR EACH ROW
WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.is_stock_tracked IS DISTINCT FROM NEW.is_stock_tracked)
EXECUTE FUNCTION private.refresh_menu_availability_from_inventory_item();

DO $block$
DECLARE
  v_menu record;
BEGIN
  FOR v_menu IN SELECT restaurant_id, id FROM public.menu_items LOOP
    PERFORM private.refresh_menu_item_stock_availability(v_menu.restaurant_id, v_menu.id);
  END LOOP;
END;
$block$;
