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
  ), missing_packaging AS (
    SELECT
      request.menu_item_id,
      menu.name AS menu_item_name,
      NULL::uuid AS inventory_item_id,
      'Kemasan belum diatur'::text AS packaging_name,
      0::numeric AS required_quantity,
      0::numeric AS available_quantity
    FROM requested_lines request
    JOIN public.menu_items menu
      ON menu.id = request.menu_item_id
     AND menu.restaurant_id = p_restaurant_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.menu_category_packaging_components component
      WHERE component.category_id = menu.category_id
        AND component.restaurant_id = menu.restaurant_id
        AND component.service_type = 'takeaway'::public.menu_service_type
        AND component.is_default
        AND NOT component.is_optional
        AND (menu.packaging_selection_ids IS NULL OR component.id = ANY(menu.packaging_selection_ids))
    )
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
  ), shortage_rows AS (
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
  )
  SELECT * FROM shortage_rows
  UNION ALL
  SELECT * FROM missing_packaging
  ORDER BY menu_item_name, packaging_name;
$function$;
