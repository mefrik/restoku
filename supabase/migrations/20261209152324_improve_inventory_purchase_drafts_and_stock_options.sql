CREATE OR REPLACE FUNCTION public.update_inventory_purchase_draft(
  p_purchase_id uuid,
  p_supplier_id uuid,
  p_purchase_date date,
  p_expected_date date,
  p_notes text,
  p_items jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_purchase public.inventory_purchases%ROWTYPE;
  v_subtotal numeric(14,2);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_purchase FROM public.inventory_purchases
  WHERE id=p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
  IF NOT private.has_restaurant_permission(v_purchase.restaurant_id,'inventory.purchase.update') THEN RAISE EXCEPTION 'Permission denied'; END IF;
  IF v_purchase.status::text <> 'draft' THEN RAISE EXCEPTION 'Only draft purchases can be edited'; END IF;
  IF p_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.inventory_suppliers s
    WHERE s.id=p_supplier_id AND s.restaurant_id=v_purchase.restaurant_id AND s.is_active
  ) THEN RAISE EXCEPTION 'Supplier is invalid or inactive'; END IF;

  v_subtotal := private.replace_inventory_purchase_items(p_purchase_id,v_purchase.restaurant_id,p_items);
  IF v_purchase.discount_amount > v_subtotal THEN RAISE EXCEPTION 'Header discount cannot exceed purchase subtotal'; END IF;
  UPDATE public.inventory_purchases
  SET supplier_id=p_supplier_id,
      purchase_date=COALESCE(p_purchase_date,CURRENT_DATE),
      expected_date=p_expected_date,
      notes=p_notes,
      subtotal=v_subtotal,
      updated_at=pg_catalog.now()
  WHERE id=p_purchase_id AND restaurant_id=v_purchase.restaurant_id;
  RETURN p_purchase_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.update_inventory_purchase_draft(uuid,uuid,date,date,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_inventory_purchase_draft(uuid,uuid,date,date,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_order_menu_stock_options(p_restaurant_id uuid,p_menu_item_id uuid)
RETURNS TABLE(option_type text,option_id uuid,is_available boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_restaurant_permission(p_restaurant_id,'order.create') THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.menu_items m WHERE m.id=p_menu_item_id AND m.restaurant_id=p_restaurant_id) THEN
    RAISE EXCEPTION 'Menu item not found';
  END IF;

  RETURN QUERY
  WITH requirements AS (
    SELECT 'variant'::text AS kind,v.id AS option_id,r.inventory_item_id,
      GREATEST(0,r.quantity + COALESCE(vr.quantity_change,0)) AS quantity
    FROM public.menu_variants v
    LEFT JOIN public.menu_item_recipes mr ON mr.menu_item_id=v.menu_item_id AND mr.restaurant_id=v.restaurant_id AND mr.is_default AND mr.is_active
    LEFT JOIN public.menu_recipe_components r ON r.recipe_id=mr.id AND r.restaurant_id=v.restaurant_id
    LEFT JOIN public.menu_variant_recipe_components vr ON vr.menu_variant_id=v.id AND vr.inventory_item_id=r.inventory_item_id AND vr.restaurant_id=v.restaurant_id
    WHERE v.restaurant_id=p_restaurant_id AND v.menu_item_id=p_menu_item_id AND v.is_active
    UNION ALL
    SELECT 'variant'::text,v.id,vr.inventory_item_id,vr.quantity_change
    FROM public.menu_variants v
    JOIN public.menu_variant_recipe_components vr ON vr.menu_variant_id=v.id AND vr.restaurant_id=v.restaurant_id
    WHERE v.restaurant_id=p_restaurant_id AND v.menu_item_id=p_menu_item_id AND v.is_active
      AND NOT EXISTS(SELECT 1 FROM public.menu_item_recipes mr JOIN public.menu_recipe_components r ON r.recipe_id=mr.id WHERE mr.menu_item_id=v.menu_item_id AND mr.restaurant_id=v.restaurant_id AND mr.is_default AND mr.is_active AND r.inventory_item_id=vr.inventory_item_id)
    UNION ALL
    SELECT 'addon'::text,a.id,c.inventory_item_id,c.quantity
    FROM public.menu_item_addon_groups mig
    JOIN public.menu_addon_groups g ON g.id=mig.addon_group_id AND g.restaurant_id=mig.restaurant_id AND g.is_active
    JOIN public.menu_addons a ON a.addon_group_id=g.id AND a.restaurant_id=g.restaurant_id AND a.is_active
    JOIN public.menu_addon_recipe_components c ON c.menu_addon_id=a.id AND c.restaurant_id=a.restaurant_id
    WHERE mig.restaurant_id=p_restaurant_id AND mig.menu_item_id=p_menu_item_id
  ), checked AS (
    SELECT q.kind,q.option_id,COALESCE(bool_and(
      CASE WHEN i.id IS NULL OR NOT i.is_active THEN false
           WHEN NOT i.is_stock_tracked THEN true
           ELSE COALESCE(b.quantity_on_hand,0) >= q.quantity END
    ),true) AS available
    FROM requirements q
    LEFT JOIN public.inventory_items i ON i.id=q.inventory_item_id AND i.restaurant_id=p_restaurant_id
    LEFT JOIN public.inventory_stock_balances b ON b.inventory_item_id=i.id AND b.restaurant_id=p_restaurant_id
    GROUP BY q.kind,q.option_id
  )
  SELECT 'variant'::text,v.id,COALESCE(c.available,true) FROM public.menu_variants v
    LEFT JOIN checked c ON c.kind='variant' AND c.option_id=v.id
    WHERE v.restaurant_id=p_restaurant_id AND v.menu_item_id=p_menu_item_id AND v.is_active
  UNION ALL
  SELECT 'addon'::text,a.id,COALESCE(c.available,true) FROM public.menu_item_addon_groups mig
    JOIN public.menu_addon_groups g ON g.id=mig.addon_group_id AND g.restaurant_id=mig.restaurant_id AND g.is_active
    JOIN public.menu_addons a ON a.addon_group_id=g.id AND a.restaurant_id=g.restaurant_id AND a.is_active
    LEFT JOIN checked c ON c.kind='addon' AND c.option_id=a.id
    WHERE mig.restaurant_id=p_restaurant_id AND mig.menu_item_id=p_menu_item_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_order_menu_stock_options(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_menu_stock_options(uuid,uuid) TO authenticated;
