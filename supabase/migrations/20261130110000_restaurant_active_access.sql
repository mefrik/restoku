
CREATE OR REPLACE FUNCTION private.is_active_restaurant_member(
    p_restaurant_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        INNER JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.restaurant_id = p_restaurant_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
          AND r.is_active = TRUE
    );
$$;

REVOKE ALL ON FUNCTION private.is_active_restaurant_member(UUID)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_active_restaurant_member(UUID)
TO authenticated;
