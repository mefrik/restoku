CREATE OR REPLACE FUNCTION public.delete_empty_restaurant(p_restaurant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_system_role_ids UUID[];
  v_settings_id UUID;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sesi login tidak valid.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.restaurants r
  WHERE r.id = p_restaurant_id
    AND r.owner_id = (SELECT auth.uid())
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restoran tidak ditemukan atau bukan milik akun ini.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.menu_items WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.menu_categories WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.menu_addon_groups WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.employee_invitations WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.roles WHERE restaurant_id = p_restaurant_id AND NOT is_system)
    OR EXISTS (
      SELECT 1 FROM public.audit_logs al
      JOIN public.restaurants r ON r.id = al.restaurant_id
      WHERE al.restaurant_id = p_restaurant_id
        AND NOT (
          al.actor_id = r.owner_id
          AND al.created_at = r.created_at
          AND al.action = 'insert'
          AND (
            (al.module = 'access_control' AND al.entity_type = 'roles' AND coalesce(al.new_values->>'is_system', 'false') = 'true')
            OR (al.module = 'settings' AND al.entity_type = 'restaurant_settings')
          )
        )
    )
    OR EXISTS (SELECT 1 FROM public.employee_role_history WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.employee_transfer_history WHERE from_restaurant_id = p_restaurant_id OR to_restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.inventory_items WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.inventory_purchases WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.inventory_suppliers WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.inventory_stock_adjustments WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.inventory_stocktakes WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.restaurant_tables WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.qr_ordering_sessions WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.restaurant_promotions WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.restaurant_tax_rates WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.restaurant_service_charges WHERE restaurant_id = p_restaurant_id)
    OR EXISTS (SELECT 1 FROM public.kitchen_stations WHERE restaurant_id = p_restaurant_id)
  THEN
    RAISE EXCEPTION 'Restoran belum kosong. Data menu, transaksi, inventori, meja, atau aktivitas tim masih tersimpan.' USING ERRCODE = '23514';
  END IF;

  SELECT array_agg(id) INTO v_system_role_ids
  FROM public.roles
  WHERE restaurant_id = p_restaurant_id AND is_system;

  SELECT id INTO v_settings_id
  FROM public.restaurant_settings
  WHERE restaurant_id = p_restaurant_id;

  DELETE FROM public.roles WHERE restaurant_id = p_restaurant_id AND is_system;
  DELETE FROM public.restaurant_settings WHERE restaurant_id = p_restaurant_id;
  DELETE FROM public.inventory_settings WHERE restaurant_id = p_restaurant_id;

  DELETE FROM public.audit_logs al
  USING public.restaurants r
  WHERE al.restaurant_id = p_restaurant_id
    AND r.id = al.restaurant_id
    AND (
      (
        al.actor_id = r.owner_id
        AND al.created_at = r.created_at
        AND al.action = 'insert'
        AND (
          (al.module = 'access_control' AND al.entity_type = 'roles' AND coalesce(al.new_values->>'is_system', 'false') = 'true')
          OR (al.module = 'settings' AND al.entity_type = 'restaurant_settings')
        )
      )
      OR (
        al.action = 'delete'
        AND al.module = 'access_control'
        AND al.entity_type = 'roles'
        AND al.actor_id = r.owner_id
        AND al.created_at = transaction_timestamp()
        AND al.entity_id = ANY(coalesce(v_system_role_ids, ARRAY[]::UUID[]))
        AND coalesce(al.old_values->>'is_system', 'false') = 'true'
      )
      OR (
        al.action = 'delete'
        AND al.module = 'settings'
        AND al.entity_type = 'restaurant_settings'
        AND al.actor_id = r.owner_id
        AND al.created_at = transaction_timestamp()
        AND al.entity_id = v_settings_id
      )
    );

  DELETE FROM public.restaurants WHERE id = p_restaurant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_empty_restaurant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_empty_restaurant(UUID) TO authenticated;
