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
         OR t.quantity > COALESCE(b.quantity_on_hand, 0)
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

CREATE OR REPLACE FUNCTION private.refresh_menu_availability_from_recipe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_restaurant_id uuid := COALESCE(NEW.restaurant_id, OLD.restaurant_id);
  v_recipe_id uuid;
  v_menu_item_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'menu_item_recipes' THEN
    v_recipe_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSE
    v_recipe_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.recipe_id ELSE NEW.recipe_id END;
  END IF;
  SELECT r.menu_item_id INTO v_menu_item_id
  FROM public.menu_item_recipes r
  WHERE r.id = v_recipe_id AND r.restaurant_id = v_restaurant_id;
  IF v_menu_item_id IS NOT NULL THEN
    PERFORM private.refresh_menu_item_stock_availability(v_restaurant_id, v_menu_item_id);
  END IF;
  IF TG_TABLE_NAME = 'menu_item_recipes' THEN
    IF TG_OP <> 'INSERT' AND OLD.menu_item_id IS DISTINCT FROM v_menu_item_id THEN
      PERFORM private.refresh_menu_item_stock_availability(OLD.restaurant_id, OLD.menu_item_id);
    END IF;
    IF TG_OP <> 'DELETE' THEN
      PERFORM private.refresh_menu_item_stock_availability(NEW.restaurant_id, NEW.menu_item_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.refresh_menu_availability_from_variant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_variant_id uuid;
  v_restaurant_id uuid := COALESCE(NEW.restaurant_id, OLD.restaurant_id);
  v_menu_item_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'menu_variants' THEN
    v_variant_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSE
    v_variant_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.menu_variant_id ELSE NEW.menu_variant_id END;
  END IF;
  SELECT v.menu_item_id INTO v_menu_item_id
  FROM public.menu_variants v
  WHERE v.id = v_variant_id AND v.restaurant_id = v_restaurant_id;
  IF v_menu_item_id IS NOT NULL THEN
    PERFORM private.refresh_menu_item_stock_availability(v_restaurant_id, v_menu_item_id);
  END IF;
  IF TG_TABLE_NAME = 'menu_variants' THEN
    IF TG_OP <> 'INSERT' AND OLD.menu_item_id IS DISTINCT FROM v_menu_item_id THEN
      PERFORM private.refresh_menu_item_stock_availability(OLD.restaurant_id, OLD.menu_item_id);
    END IF;
    IF TG_OP <> 'DELETE' THEN
      PERFORM private.refresh_menu_item_stock_availability(NEW.restaurant_id, NEW.menu_item_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.refresh_menu_availability_from_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_item_id uuid := COALESCE(NEW.inventory_item_id, OLD.inventory_item_id);
  v_restaurant_id uuid := COALESCE(NEW.restaurant_id, OLD.restaurant_id);
  v_menu record;
BEGIN
  FOR v_menu IN
    SELECT DISTINCT r.menu_item_id
    FROM public.menu_item_recipes r
    JOIN public.menu_recipe_components c ON c.recipe_id = r.id AND c.restaurant_id = r.restaurant_id
    WHERE c.restaurant_id = v_restaurant_id AND c.inventory_item_id = v_item_id
    UNION
    SELECT DISTINCT v.menu_item_id
    FROM public.menu_variants v
    JOIN public.menu_variant_recipe_components c ON c.menu_variant_id = v.id AND c.restaurant_id = v.restaurant_id
    WHERE c.restaurant_id = v_restaurant_id AND c.inventory_item_id = v_item_id
  LOOP
    PERFORM private.refresh_menu_item_stock_availability(v_restaurant_id, v_menu.menu_item_id);
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS refresh_menu_availability_recipe_components ON public.menu_recipe_components;
CREATE TRIGGER refresh_menu_availability_recipe_components
AFTER INSERT OR UPDATE OR DELETE ON public.menu_recipe_components
FOR EACH ROW EXECUTE FUNCTION private.refresh_menu_availability_from_recipe();

DROP TRIGGER IF EXISTS refresh_menu_availability_recipes ON public.menu_item_recipes;
CREATE TRIGGER refresh_menu_availability_recipes
AFTER INSERT OR UPDATE OR DELETE ON public.menu_item_recipes
FOR EACH ROW EXECUTE FUNCTION private.refresh_menu_availability_from_recipe();

DROP TRIGGER IF EXISTS refresh_menu_availability_variant_components ON public.menu_variant_recipe_components;
CREATE TRIGGER refresh_menu_availability_variant_components
AFTER INSERT OR UPDATE OR DELETE ON public.menu_variant_recipe_components
FOR EACH ROW EXECUTE FUNCTION private.refresh_menu_availability_from_variant();

DROP TRIGGER IF EXISTS refresh_menu_availability_variants ON public.menu_variants;
CREATE TRIGGER refresh_menu_availability_variants
AFTER INSERT OR UPDATE OR DELETE ON public.menu_variants
FOR EACH ROW EXECUTE FUNCTION private.refresh_menu_availability_from_variant();

DROP TRIGGER IF EXISTS refresh_menu_availability_stock_balance ON public.inventory_stock_balances;
CREATE TRIGGER refresh_menu_availability_stock_balance
AFTER INSERT OR UPDATE OF quantity_on_hand OR DELETE ON public.inventory_stock_balances
FOR EACH ROW EXECUTE FUNCTION private.refresh_menu_availability_from_balance();

DO $block$
DECLARE
  v_menu record;
BEGIN
  FOR v_menu IN SELECT restaurant_id, id FROM public.menu_items LOOP
    PERFORM private.refresh_menu_item_stock_availability(v_menu.restaurant_id, v_menu.id);
  END LOOP;
END;
$block$;
