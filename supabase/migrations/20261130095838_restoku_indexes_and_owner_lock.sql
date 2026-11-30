
-- Cover foreign-key lookups to keep joins and deletes efficient.
CREATE INDEX IF NOT EXISTS idx_restaurants_owner_id
ON public.restaurants(owner_id);

CREATE INDEX IF NOT EXISTS idx_restaurant_members_assigned_by
ON public.restaurant_members(assigned_by);
CREATE INDEX IF NOT EXISTS idx_restaurant_members_role_restaurant
ON public.restaurant_members(role_id, restaurant_id);

CREATE INDEX IF NOT EXISTS idx_roles_created_by
ON public.roles(created_by);

CREATE INDEX IF NOT EXISTS idx_member_permission_overrides_created_by
ON public.member_permission_overrides(created_by);

CREATE INDEX IF NOT EXISTS idx_employee_invitations_accepted_by
ON public.employee_invitations(accepted_by);
CREATE INDEX IF NOT EXISTS idx_employee_invitations_invited_by
ON public.employee_invitations(invited_by);
CREATE INDEX IF NOT EXISTS idx_employee_invitations_role_restaurant
ON public.employee_invitations(role_id, restaurant_id);

CREATE INDEX IF NOT EXISTS idx_employee_role_history_changed_by
ON public.employee_role_history(changed_by);
CREATE INDEX IF NOT EXISTS idx_employee_role_history_restaurant
ON public.employee_role_history(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_role_history_membership_restaurant
ON public.employee_role_history(membership_id, restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_role_history_new_role_restaurant
ON public.employee_role_history(new_role_id, restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_role_history_previous_role_restaurant
ON public.employee_role_history(previous_role_id, restaurant_id);

CREATE INDEX IF NOT EXISTS idx_employee_transfer_history_transferred_by
ON public.employee_transfer_history(transferred_by);
CREATE INDEX IF NOT EXISTS idx_employee_transfer_history_to_membership
ON public.employee_transfer_history(to_membership_id, employee_id, to_restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_transfer_history_to_role
ON public.employee_transfer_history(to_role_id, to_restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_transfer_history_from_membership
ON public.employee_transfer_history(from_membership_id, employee_id, from_restaurant_id);
CREATE INDEX IF NOT EXISTS idx_employee_transfer_history_from_role
ON public.employee_transfer_history(from_role_id, from_restaurant_id);

-- Serialize Owner/employee overlap checks on the user's profile row.
CREATE OR REPLACE FUNCTION private.prevent_owner_employee_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_TABLE_NAME = 'restaurant_members' THEN
        PERFORM 1
        FROM public.profiles p
        WHERE p.id = NEW.user_id
        FOR UPDATE;

        IF NEW.assignment_status = 'active'
           AND EXISTS (
               SELECT 1 FROM public.restaurants r
               WHERE r.owner_id = NEW.user_id
           ) THEN
            RAISE EXCEPTION 'A restaurant Owner cannot also be assigned as an employee.';
        END IF;
    ELSIF TG_TABLE_NAME = 'restaurants' THEN
        PERFORM 1
        FROM public.profiles p
        WHERE p.id = NEW.owner_id
        FOR UPDATE;

        IF EXISTS (
            SELECT 1 FROM public.restaurant_members rm
            WHERE rm.user_id = NEW.owner_id
              AND rm.assignment_status = 'active'
        ) THEN
            RAISE EXCEPTION 'An active employee cannot become a restaurant Owner.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_owner_employee_overlap_members
ON public.restaurant_members;

CREATE TRIGGER trg_prevent_owner_employee_overlap_members
BEFORE INSERT OR UPDATE OF user_id, assignment_status
ON public.restaurant_members
FOR EACH ROW
EXECUTE FUNCTION private.prevent_owner_employee_overlap();
;
