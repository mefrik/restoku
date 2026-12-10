CREATE OR REPLACE FUNCTION private.get_takeaway_packaging_stock_shortages(
  p_restaurant_id uuid,
  p_items jsonb
)
RETURNS TABLE (
  menu_item_id uuid,
  menu_item_name text,
  inventory_item_id uuid,
  packaging_name text,
  required_quantity numeric,
  available_quantity numeric
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH requested_lines AS (
    SELECT
      (entry.value->>'menu_item_id')::uuid AS menu_item_id,
      GREATEST(COALESCE(NULLIF(entry.value->>'quantity','')::numeric, 1), 0) AS quantity
    FROM pg_catalog.jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) entry(value)
    WHERE NULLIF(entry.value->>'menu_item_id','') IS NOT NULL
  ), package_lines AS (
    SELECT
      request.menu_item_id,
      menu.name AS menu_item_name,
      component.inventory_item_id,
      inventory.name AS packaging_name,
      component.quantity * request.quantity AS required_quantity,
      inventory.is_active,
      inventory.is_stock_tracked,
      COALESCE(balance.quantity_on_hand, 0) AS available_quantity
    FROM requested_lines request
    JOIN public.menu_items menu
      ON menu.id = request.menu_item_id
     AND menu.restaurant_id = p_restaurant_id
    JOIN public.menu_category_packaging_components component
      ON component.category_id = menu.category_id
     AND component.restaurant_id = menu.restaurant_id
     AND component.service_type = 'takeaway'::public.menu_service_type
     AND component.is_default
     AND NOT component.is_optional
     AND (menu.packaging_selection_ids IS NULL OR component.id = ANY(menu.packaging_selection_ids))
    LEFT JOIN public.inventory_items inventory
      ON inventory.id = component.inventory_item_id
     AND inventory.restaurant_id = component.restaurant_id
    LEFT JOIN public.inventory_stock_balances balance
      ON balance.inventory_item_id = component.inventory_item_id
     AND balance.restaurant_id = component.restaurant_id
  ), totals AS (
    SELECT inventory_item_id, SUM(required_quantity) AS required_quantity
    FROM package_lines
    GROUP BY inventory_item_id
  ), shortage_ids AS (
    SELECT total.inventory_item_id
    FROM totals total
    LEFT JOIN package_lines package ON package.inventory_item_id = total.inventory_item_id
    GROUP BY total.inventory_item_id, total.required_quantity
    HAVING BOOL_OR(
      package.is_active IS DISTINCT FROM TRUE
      OR (package.is_stock_tracked AND total.required_quantity > package.available_quantity)
    )
  )
  SELECT DISTINCT
    package.menu_item_id,
    package.menu_item_name,
    package.inventory_item_id,
    package.packaging_name,
    total.required_quantity,
    package.available_quantity
  FROM package_lines package
  JOIN shortage_ids shortage USING (inventory_item_id)
  JOIN totals total USING (inventory_item_id)
  ORDER BY package.menu_item_name, package.packaging_name;
$function$;

REVOKE ALL ON FUNCTION private.get_takeaway_packaging_stock_shortages(uuid, jsonb)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_takeaway_packaging_stock_shortages(
  p_restaurant_id uuid,
  p_items jsonb
)
RETURNS TABLE (
  menu_item_id uuid,
  menu_item_name text,
  inventory_item_id uuid,
  packaging_name text,
  required_quantity numeric,
  available_quantity numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id, 'order.create') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be an array';
  END IF;
  RETURN QUERY
  SELECT * FROM private.get_takeaway_packaging_stock_shortages(p_restaurant_id, p_items);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_takeaway_packaging_stock_shortages(uuid, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_takeaway_packaging_stock_shortages(uuid, jsonb)
  TO authenticated;

-- Keep the server-side order boundary authoritative if stock changes after the
-- cashier's availability check. QR-created orders use the same protection.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;

  IF position('TAKEAWAY_PACKAGING_STOCK_UNAVAILABLE' IN v_definition) > 0 THEN
    RETURN;
  END IF;

  v_updated := replace(
    v_definition,
    'v_order_number TEXT;',
    $declaration$v_order_number TEXT;
 v_packaging_shortage TEXT;$declaration$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add takeaway packaging stock validation state';
  END IF;

  v_definition := v_updated;
  v_updated := replace(
    v_definition,
    $before$ v_order_number := COALESCE(NULLIF(pg_catalog.btrim(v_settings.order_number_prefix),''),'ORD')$before$,
    $after$ IF p_service_type='takeaway'::public.order_service_type THEN
   SELECT pg_catalog.string_agg(DISTINCT package.packaging_name||' ('||package.menu_item_name||')', ', ')
   INTO v_packaging_shortage
   FROM private.get_takeaway_packaging_stock_shortages(p_restaurant_id,p_items) package;
   IF v_packaging_shortage IS NOT NULL THEN
     RAISE EXCEPTION 'TAKEAWAY_PACKAGING_STOCK_UNAVAILABLE: %',v_packaging_shortage;
   END IF;
 END IF;

 v_order_number := COALESCE(NULLIF(pg_catalog.btrim(v_settings.order_number_prefix),''),'ORD')$after$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add takeaway packaging stock validation to create_order';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
