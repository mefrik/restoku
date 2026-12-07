-- Limit employee reads of inventory records to the employee who created or
-- performed them. Existing permissive policies continue to enforce module
-- permissions; restrictive policies below add the creator boundary.

CREATE OR REPLACE FUNCTION private.can_view_employee_inventory_record(
  p_restaurant_id uuid,
  p_creator_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL THEN FALSE
    WHEN EXISTS (
      SELECT 1
      FROM public.restaurants r
      WHERE r.id = p_restaurant_id
        AND r.owner_id = (SELECT auth.uid())
        AND r.is_active = TRUE
    ) THEN TRUE
    WHEN EXISTS (
      SELECT 1
      FROM public.restaurant_members rm
      JOIN public.restaurants r ON r.id = rm.restaurant_id AND r.is_active = TRUE
      JOIN public.roles ro ON ro.id = rm.role_id
        AND ro.restaurant_id = rm.restaurant_id
        AND ro.is_active = TRUE
        AND ro.is_system = TRUE
        AND lower(ro.name) = 'manager'
      WHERE rm.restaurant_id = p_restaurant_id
        AND rm.user_id = (SELECT auth.uid())
        AND rm.assignment_status = 'active'
        AND rm.access_status = 'enabled'
    ) THEN TRUE
    ELSE p_creator_id = (SELECT auth.uid())
  END
$function$;

REVOKE ALL ON FUNCTION private.can_view_employee_inventory_record(uuid, uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_view_employee_inventory_record(uuid, uuid) TO authenticated;

CREATE POLICY employee_inventory_categories_select
  ON public.inventory_categories AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_items_select
  ON public.inventory_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_suppliers_select
  ON public.inventory_suppliers AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_purchases_select
  ON public.inventory_purchases AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_stock_adjustments_select
  ON public.inventory_stock_adjustments AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_stocktakes_select
  ON public.inventory_stocktakes AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, created_by)));

CREATE POLICY employee_inventory_stock_movements_select
  ON public.inventory_stock_movements AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, performed_by)));

CREATE POLICY employee_inventory_purchase_receipts_select
  ON public.inventory_purchase_receipts AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT private.can_view_employee_inventory_record(restaurant_id, received_by)));

CREATE POLICY employee_inventory_stocktake_items_select
  ON public.inventory_stocktake_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    (SELECT private.can_view_employee_inventory_record(restaurant_id, counted_by))
    OR EXISTS (
      SELECT 1
      FROM public.inventory_stocktakes st
      WHERE st.id = inventory_stocktake_items.stocktake_id
        AND st.restaurant_id = inventory_stocktake_items.restaurant_id
        AND (SELECT private.can_view_employee_inventory_record(st.restaurant_id, st.created_by))
    )
  );

CREATE POLICY employee_inventory_item_unit_conversions_select
  ON public.inventory_item_unit_conversions AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.inventory_items i
      WHERE i.id = inventory_item_unit_conversions.inventory_item_id
        AND i.restaurant_id = inventory_item_unit_conversions.restaurant_id
        AND (SELECT private.can_view_employee_inventory_record(i.restaurant_id, i.created_by))
    )
  );

CREATE POLICY employee_inventory_stock_balances_select
  ON public.inventory_stock_balances AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.inventory_items i
      WHERE i.id = inventory_stock_balances.inventory_item_id
        AND i.restaurant_id = inventory_stock_balances.restaurant_id
        AND (SELECT private.can_view_employee_inventory_record(i.restaurant_id, i.created_by))
    )
  );

CREATE POLICY employee_inventory_purchase_items_select
  ON public.inventory_purchase_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.inventory_purchases p
      WHERE p.id = inventory_purchase_items.purchase_id
        AND p.restaurant_id = inventory_purchase_items.restaurant_id
        AND (SELECT private.can_view_employee_inventory_record(p.restaurant_id, p.created_by))
    )
  );

CREATE POLICY employee_inventory_purchase_receipt_items_select
  ON public.inventory_purchase_receipt_items AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.inventory_purchase_receipts pr
      WHERE pr.id = inventory_purchase_receipt_items.receipt_id
        AND pr.restaurant_id = inventory_purchase_receipt_items.restaurant_id
        AND (SELECT private.can_view_employee_inventory_record(pr.restaurant_id, pr.received_by))
    )
  );
