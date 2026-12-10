CREATE TABLE IF NOT EXISTS public.menu_category_packaging_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.menu_categories(id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  service_type public.menu_service_type NOT NULL DEFAULT 'takeaway',
  quantity numeric(14,4) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  is_default boolean NOT NULL DEFAULT true,
  is_optional boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_category_packaging_components_takeaway_only CHECK (service_type = 'takeaway'),
  CONSTRAINT menu_category_packaging_components_default_required CHECK (NOT (is_default AND is_optional)),
  CONSTRAINT menu_category_packaging_components_unique UNIQUE (restaurant_id, category_id, inventory_item_id, service_type)
);

CREATE INDEX IF NOT EXISTS menu_category_packaging_components_category_idx
  ON public.menu_category_packaging_components (restaurant_id, category_id, service_type, sort_order);

ALTER TABLE public.menu_category_packaging_components ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_category_packaging_select ON public.menu_category_packaging_components;
CREATE POLICY menu_category_packaging_select ON public.menu_category_packaging_components
  FOR SELECT TO authenticated
  USING (private.has_restaurant_permission(restaurant_id, 'menu.packaging.view'));

DROP POLICY IF EXISTS menu_category_packaging_insert ON public.menu_category_packaging_components;
CREATE POLICY menu_category_packaging_insert ON public.menu_category_packaging_components
  FOR INSERT TO authenticated
  WITH CHECK (private.has_restaurant_permission(restaurant_id, 'menu.packaging.create'));

DROP POLICY IF EXISTS menu_category_packaging_update ON public.menu_category_packaging_components;
CREATE POLICY menu_category_packaging_update ON public.menu_category_packaging_components
  FOR UPDATE TO authenticated
  USING (private.has_restaurant_permission(restaurant_id, 'menu.packaging.update'))
  WITH CHECK (private.has_restaurant_permission(restaurant_id, 'menu.packaging.update'));

DROP POLICY IF EXISTS menu_category_packaging_delete ON public.menu_category_packaging_components;
CREATE POLICY menu_category_packaging_delete ON public.menu_category_packaging_components
  FOR DELETE TO authenticated
  USING (private.has_restaurant_permission(restaurant_id, 'menu.packaging.delete'));

-- Preserve the current per-menu package settings when a category has not yet
-- received a category-level configuration.
INSERT INTO public.menu_category_packaging_components (
  restaurant_id, category_id, inventory_item_id, service_type, quantity,
  unit_price, is_default, is_optional, sort_order
)
SELECT DISTINCT ON (mi.restaurant_id, mi.category_id, pc.inventory_item_id, pc.service_type)
  mi.restaurant_id, mi.category_id, pc.inventory_item_id, pc.service_type,
  pc.quantity, pc.unit_price, pc.is_default, pc.is_optional, pc.sort_order
FROM public.menu_item_packaging_components pc
JOIN public.menu_items mi ON mi.id = pc.menu_item_id AND mi.restaurant_id = pc.restaurant_id
WHERE mi.category_id IS NOT NULL AND pc.service_type = 'takeaway'
ORDER BY mi.restaurant_id, mi.category_id, pc.inventory_item_id, pc.service_type, pc.updated_at DESC NULLS LAST, pc.created_at DESC
ON CONFLICT (restaurant_id, category_id, inventory_item_id, service_type) DO NOTHING;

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
  ORDER BY mi.id, pc.sort_order, ii.name;
END;
$function$;

-- Update order creation to snapshot category-level packaging into each order
-- item. Historical orders remain unchanged because they use order snapshots.
DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_get_functiondef(
    'public.create_order(uuid,public.order_service_type,jsonb,uuid,uuid,text,text,text,text,text)'::regprocedure
  ) INTO v_definition;
  v_definition := replace(v_definition, 'public.menu_item_packaging_components', 'public.menu_category_packaging_components');
  v_definition := replace(v_definition, 'pc.menu_item_id=v_menu.id', 'pc.category_id=v_menu.category_id');
  v_definition := replace(v_definition, 'pc.menu_item_id = v_menu.id', 'pc.category_id = v_menu.category_id');
  EXECUTE v_definition;
END;
$migration$;
