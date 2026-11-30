
-- Move the RLS helper out of the exposed public schema.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.is_active_restaurant_member(p_restaurant_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        WHERE rm.restaurant_id = p_restaurant_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
    );
$$;

REVOKE ALL ON FUNCTION private.is_active_restaurant_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_active_restaurant_member(UUID) TO authenticated;

DROP POLICY IF EXISTS "Employees can view their assigned restaurant" ON public.restaurants;
CREATE POLICY "Employees can view their assigned restaurant"
ON public.restaurants
FOR SELECT
TO authenticated
USING (private.is_active_restaurant_member(id));

DROP FUNCTION IF EXISTS public.is_active_restaurant_member(UUID);

-- Owners need to see profile details for employees assigned to their restaurants.
CREATE POLICY "Owners can view assigned employee profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r ON r.id = rm.restaurant_id
        WHERE rm.user_id = profiles.id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Enforce that a user cannot simultaneously be an Owner and an employee.
CREATE OR REPLACE FUNCTION private.prevent_owner_employee_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_TABLE_NAME = 'restaurant_members' THEN
        IF EXISTS (
            SELECT 1
            FROM public.restaurants r
            WHERE r.owner_id = NEW.user_id
        ) THEN
            RAISE EXCEPTION 'A restaurant Owner cannot also be assigned as an employee.';
        END IF;
    ELSIF TG_TABLE_NAME = 'restaurants' THEN
        IF EXISTS (
            SELECT 1
            FROM public.restaurant_members rm
            WHERE rm.user_id = NEW.owner_id
              AND rm.assignment_status = 'active'
        ) THEN
            RAISE EXCEPTION 'An active employee cannot become a restaurant Owner.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.prevent_owner_employee_overlap() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_prevent_owner_employee_overlap_members
BEFORE INSERT OR UPDATE OF user_id
ON public.restaurant_members
FOR EACH ROW
EXECUTE FUNCTION private.prevent_owner_employee_overlap();

CREATE TRIGGER trg_prevent_owner_employee_overlap_restaurants
BEFORE INSERT OR UPDATE OF owner_id
ON public.restaurants
FOR EACH ROW
EXECUTE FUNCTION private.prevent_owner_employee_overlap();
;
