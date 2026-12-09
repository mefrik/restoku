-- Connect inventory components to menu items and allow takeaway packaging
-- prices to be charged to customers.

ALTER TABLE public.menu_item_packaging_components
  ADD COLUMN IF NOT EXISTS unit_price numeric(14,2) NOT NULL DEFAULT 0
    CHECK (unit_price >= 0);

ALTER TABLE public.order_item_packaging
  ADD COLUMN IF NOT EXISTS unit_price numeric(14,2) NOT NULL DEFAULT 0
    CHECK (unit_price >= 0);

-- Cashiers need only the package names and prices for order checkout, not
-- direct access to inventory balances and costs.
CREATE OR REPLACE FUNCTION public.get_takeaway_packaging(p_restaurant_id uuid)
RETURNS TABLE (
  menu_item_id uuid,
  inventory_item_id uuid,
  packaging_name text,
  quantity numeric,
  unit_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL
     OR NOT private.has_restaurant_permission(p_restaurant_id, 'order.create') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  RETURN QUERY
  SELECT pc.menu_item_id, pc.inventory_item_id, ii.name,
         pc.quantity, pc.unit_price
  FROM public.menu_item_packaging_components pc
  JOIN public.inventory_items ii
    ON ii.id = pc.inventory_item_id
   AND ii.restaurant_id = pc.restaurant_id
  WHERE pc.restaurant_id = p_restaurant_id
    AND pc.service_type = 'takeaway'::public.menu_service_type
    AND pc.is_default = TRUE
    AND pc.is_optional = FALSE
  ORDER BY pc.menu_item_id, pc.sort_order, ii.name;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_takeaway_packaging(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_takeaway_packaging(uuid)
  TO authenticated;

-- The existing order RPC already snapshots selected packaging. Extend it to
-- snapshot customer prices and include required packaging in the order line,
-- subtotal, tax, and total calculation.
DO $migration$
DECLARE
  v_definition text;
  v_updated text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  )
  INTO v_definition;

  IF position('v_packaging_total NUMERIC(14,2)' IN v_definition) > 0 THEN
    RETURN;
  END IF;

  v_updated := replace(
    v_definition,
    $old$v_addon_total NUMERIC(14,2);$old$,
    $new$v_addon_total NUMERIC(14,2);
 v_packaging_total NUMERIC(14,2) := 0;$new$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add the packaging total variable to create_order';
  END IF;
  v_definition := v_updated;

  v_updated := replace(
    v_definition,
    $old$ LOOP
   IF NULLIF(v_item->>'menu_item_id','') IS NULL THEN$old$,
    $new$ LOOP
   v_packaging_total := 0;
   IF NULLIF(v_item->>'menu_item_id','') IS NULL THEN$new$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not reset packaging total for each order item';
  END IF;
  v_definition := v_updated;

  v_updated := replace(
    v_definition,
    $old$service_type,quantity,unit_cost,is_optional
     )
     SELECT p_restaurant_id,v_order_item_id,pc.inventory_item_id,ii.name,
            pc.service_type,pc.quantity,COALESCE(sb.average_unit_cost,0),pc.is_optional$old$,
    $new$service_type,quantity,unit_cost,unit_price,is_optional
     )
     SELECT p_restaurant_id,v_order_item_id,pc.inventory_item_id,ii.name,
            pc.service_type,pc.quantity,COALESCE(sb.average_unit_cost,0),pc.unit_price,pc.is_optional$new$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not snapshot the packaging selling price';
  END IF;
  v_definition := v_updated;

  v_updated := replace(
    v_definition,
    $old$   v_line_total := (v_unit_price+v_addon_total)*v_qty;$old$,
    $new$   SELECT COALESCE(SUM(pc.quantity * pc.unit_price),0)
   INTO v_packaging_total
   FROM public.menu_item_packaging_components pc
   WHERE pc.menu_item_id=v_menu.id
     AND pc.restaurant_id=p_restaurant_id
     AND pc.service_type::text=p_service_type::text
     AND ((pc.is_default=true AND pc.is_optional=false)
       OR EXISTS (
         SELECT 1
         FROM pg_catalog.jsonb_array_elements_text(COALESCE(v_item->'packaging','[]'::jsonb)) x
         WHERE x.value=pc.id::text
       ));

   v_line_total := (v_unit_price+v_addon_total+v_packaging_total)*v_qty;$new$
  );
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not add packaging selling price to the order total';
  END IF;

  EXECUTE v_updated;
END;
$migration$;
