CREATE POLICY "Order creators can view active default service charges"
ON public.restaurant_service_charges
FOR SELECT
TO authenticated
USING (
  is_active
  AND is_default
  AND private.has_restaurant_permission(restaurant_id, 'order.create')
);
