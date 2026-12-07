CREATE OR REPLACE FUNCTION public.delete_empty_restaurant(p_restaurant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
    OR EXISTS (SELECT 1 FROM public.audit_logs WHERE restaurant_id = p_restaurant_id)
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

  DELETE FROM public.roles WHERE restaurant_id = p_restaurant_id AND is_system;
  DELETE FROM public.restaurants WHERE id = p_restaurant_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_empty_restaurant(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_empty_restaurant(UUID) TO authenticated;
