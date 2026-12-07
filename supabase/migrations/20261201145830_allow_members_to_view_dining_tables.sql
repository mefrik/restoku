-- All active restaurant members need table names for dine-in order entry.
-- Management writes remain controlled by their separate RLS policies.
ALTER POLICY "Users can view dining tables" ON public.restaurant_tables
  USING (
    (SELECT private.is_active_restaurant_member(restaurant_id))
    OR (SELECT private.has_restaurant_permission(restaurant_id, 'table.view'))
  );
