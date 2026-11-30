
-- Restoku follow-up hardening after initial schema

-- Employees may read only the restaurant where they have an active,
-- enabled assignment. SECURITY DEFINER avoids recursive membership RLS.
CREATE OR REPLACE FUNCTION public.is_active_restaurant_member(p_restaurant_id UUID)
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

REVOKE ALL ON FUNCTION public.is_active_restaurant_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_restaurant_member(UUID) TO authenticated;

CREATE POLICY "Employees can view their assigned restaurant"
ON public.restaurants
FOR SELECT
TO authenticated
USING (public.is_active_restaurant_member(id));

-- Ensure profile name fallback never inserts an empty string.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, email)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
            NULLIF(NEW.raw_user_meta_data ->> 'name', ''),
            NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
            'User'
        ),
        NEW.email
    );
    RETURN NEW;
END;
$$;

-- Invitation roles must always be explicit.
ALTER TABLE public.employee_invitations
ALTER COLUMN role_id SET NOT NULL;

-- Recreate transfer RPC with self-transfer guard and suspended historical assignment.
CREATE OR REPLACE FUNCTION public.transfer_employee(
    p_employee_id UUID,
    p_to_restaurant_id UUID,
    p_to_role_id UUID,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_membership public.restaurant_members%ROWTYPE;
    v_source_owner UUID;
    v_destination_owner UUID;
    v_new_membership_id UUID;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_employee_id = v_actor_id THEN
        RAISE EXCEPTION 'Owner cannot transfer their own account as an employee.';
    END IF;
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Transfer reason is required.';
    END IF;

    SELECT rm.* INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.user_id = p_employee_id
      AND rm.assignment_status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Employee has no active assignment.';
    END IF;
    IF v_membership.access_status <> 'enabled' THEN
        RAISE EXCEPTION 'Employee access is suspended.';
    END IF;
    IF v_membership.restaurant_id = p_to_restaurant_id THEN
        RAISE EXCEPTION 'Destination must be a different restaurant.';
    END IF;

    SELECT r.owner_id INTO v_source_owner
    FROM public.restaurants r
    WHERE r.id = v_membership.restaurant_id AND r.is_active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Source restaurant is unavailable.';
    END IF;

    SELECT r.owner_id INTO v_destination_owner
    FROM public.restaurants r
    WHERE r.id = p_to_restaurant_id AND r.is_active = TRUE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Destination restaurant is unavailable.';
    END IF;

    IF v_source_owner <> v_actor_id OR v_destination_owner <> v_actor_id THEN
        RAISE EXCEPTION 'You must own both restaurants to transfer this employee.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.roles ro
        WHERE ro.id = p_to_role_id
          AND ro.restaurant_id = p_to_restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invalid or inactive destination role.';
    END IF;

    UPDATE public.restaurant_members
    SET assignment_status = 'transferred',
        access_status = 'suspended',
        ended_at = v_now,
        updated_at = v_now
    WHERE id = v_membership.id;

    INSERT INTO public.restaurant_members (
        restaurant_id, user_id, assigned_by, role_id,
        assignment_status, access_status, joined_at
    )
    VALUES (
        p_to_restaurant_id, p_employee_id, v_actor_id, p_to_role_id,
        'active', 'enabled', v_now
    )
    RETURNING id INTO v_new_membership_id;

    INSERT INTO public.employee_transfer_history (
        employee_id, from_membership_id, to_membership_id,
        from_restaurant_id, to_restaurant_id, from_role_id, to_role_id,
        transferred_by, reason, transferred_at
    )
    VALUES (
        p_employee_id, v_membership.id, v_new_membership_id,
        v_membership.restaurant_id, p_to_restaurant_id,
        v_membership.role_id, p_to_role_id,
        v_actor_id, TRIM(p_reason), v_now
    );

    INSERT INTO public.audit_logs (
        restaurant_id, actor_id, action, module, entity_type, entity_id,
        old_values, new_values
    )
    VALUES (
        v_membership.restaurant_id, v_actor_id, 'employee.transferred',
        'employees', 'restaurant_members', v_new_membership_id,
        jsonb_build_object(
            'membership_id', v_membership.id,
            'restaurant_id', v_membership.restaurant_id,
            'role_id', v_membership.role_id
        ),
        jsonb_build_object(
            'membership_id', v_new_membership_id,
            'restaurant_id', p_to_restaurant_id,
            'role_id', p_to_role_id,
            'reason', TRIM(p_reason)
        )
    );
    RETURN v_new_membership_id;
END;
$$;

-- Owner cannot change their own employee role.
CREATE OR REPLACE FUNCTION public.change_employee_role(
    p_membership_id UUID,
    p_new_role_id UUID,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_membership public.restaurant_members%ROWTYPE;
    v_old_role_id UUID;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Role change reason is required.';
    END IF;

    SELECT rm.* INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id AND rm.assignment_status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;
    IF v_membership.user_id = v_actor_id THEN
        RAISE EXCEPTION 'Owner cannot manage their own employee role.';
    END IF;
    IF v_membership.access_status <> 'enabled' THEN
        RAISE EXCEPTION 'Employee access is suspended.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.roles ro
        WHERE ro.id = p_new_role_id
          AND ro.restaurant_id = v_membership.restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invalid or inactive role for this restaurant.';
    END IF;

    v_old_role_id := v_membership.role_id;
    IF v_old_role_id = p_new_role_id THEN
        RAISE EXCEPTION 'Employee already has this role.';
    END IF;

    UPDATE public.restaurant_members
    SET role_id = p_new_role_id, updated_at = v_now
    WHERE id = p_membership_id;

    INSERT INTO public.employee_role_history (
        membership_id, restaurant_id, previous_role_id, new_role_id,
        changed_by, reason, effective_at
    )
    VALUES (
        p_membership_id, v_membership.restaurant_id, v_old_role_id,
        p_new_role_id, v_actor_id, TRIM(p_reason), v_now
    );

    INSERT INTO public.audit_logs (
        restaurant_id, actor_id, action, module, entity_type, entity_id,
        old_values, new_values
    )
    VALUES (
        v_membership.restaurant_id, v_actor_id, 'employee.role_changed',
        'employees', 'restaurant_members', p_membership_id,
        jsonb_build_object('role_id', v_old_role_id),
        jsonb_build_object('role_id', p_new_role_id, 'reason', TRIM(p_reason))
    );
    RETURN p_membership_id;
END;
$$;

-- Owner cannot accept their own invitation.
CREATE OR REPLACE FUNCTION public.accept_employee_invitation(p_token_hash TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_user_email TEXT;
    v_email_confirmed_at TIMESTAMPTZ;
    v_invitation public.employee_invitations%ROWTYPE;
    v_new_membership_id UUID;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_token_hash IS NULL OR LENGTH(TRIM(p_token_hash)) = 0 THEN
        RAISE EXCEPTION 'Invitation token is required.';
    END IF;

    SELECT u.email, u.email_confirmed_at
    INTO v_user_email, v_email_confirmed_at
    FROM auth.users u WHERE u.id = v_actor_id;
    IF NOT FOUND OR v_user_email IS NULL THEN
        RAISE EXCEPTION 'Authenticated user email not found.';
    END IF;
    IF v_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Email verification is required.';
    END IF;

    SELECT ei.* INTO v_invitation
    FROM public.employee_invitations ei
    WHERE ei.token_hash = p_token_hash AND ei.status = 'pending'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation is invalid or no longer pending.';
    END IF;
    IF v_invitation.expires_at <= v_now THEN
        RAISE EXCEPTION 'Invitation has expired.';
    END IF;
    IF LOWER(TRIM(v_invitation.email)) <> LOWER(TRIM(v_user_email)) THEN
        RAISE EXCEPTION 'Account email does not match invitation email.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.restaurants r
        WHERE r.id = v_invitation.restaurant_id
          AND r.owner_id = v_invitation.invited_by
          AND r.owner_id <> v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Inviting restaurant is unavailable.';
    END IF;
    IF v_invitation.role_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.roles ro
        WHERE ro.id = v_invitation.role_id
          AND ro.restaurant_id = v_invitation.restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invitation role is unavailable.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.restaurant_members rm
        WHERE rm.user_id = v_actor_id AND rm.assignment_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Employee already has an active restaurant assignment.';
    END IF;

    INSERT INTO public.restaurant_members (
        restaurant_id, user_id, assigned_by, role_id,
        assignment_status, access_status, joined_at
    )
    VALUES (
        v_invitation.restaurant_id, v_actor_id, v_invitation.invited_by,
        v_invitation.role_id, 'active', 'enabled', v_now
    )
    RETURNING id INTO v_new_membership_id;

    UPDATE public.employee_invitations
    SET status = 'accepted', accepted_by = v_actor_id,
        accepted_at = v_now, updated_at = v_now
    WHERE id = v_invitation.id;

    INSERT INTO public.audit_logs (
        restaurant_id, actor_id, action, module, entity_type, entity_id, new_values
    )
    VALUES (
        v_invitation.restaurant_id, v_actor_id, 'employee.invitation_accepted',
        'employees', 'restaurant_members', v_new_membership_id,
        jsonb_build_object(
            'membership_id', v_new_membership_id,
            'invitation_id', v_invitation.id,
            'role_id', v_invitation.role_id
        )
    );
    RETURN v_new_membership_id;
END;
$$;

-- Validate NULL status and prevent Owners changing their own employee access.
CREATE OR REPLACE FUNCTION public.set_employee_access_status(
    p_membership_id UUID,
    p_access_status TEXT,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_membership public.restaurant_members%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_access_status IS NULL OR p_access_status NOT IN ('enabled', 'suspended') THEN
        RAISE EXCEPTION 'Invalid employee access status.';
    END IF;
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Access status change reason is required.';
    END IF;

    SELECT rm.* INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id AND rm.assignment_status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;
    IF v_membership.user_id = v_actor_id THEN
        RAISE EXCEPTION 'Owner cannot manage their own employee access.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;
    IF v_membership.access_status = p_access_status THEN
        RAISE EXCEPTION 'Employee already has this access status.';
    END IF;

    UPDATE public.restaurant_members
    SET access_status = p_access_status, updated_at = v_now
    WHERE id = p_membership_id;

    INSERT INTO public.audit_logs (
        restaurant_id, actor_id, action, module, entity_type, entity_id,
        old_values, new_values
    )
    VALUES (
        v_membership.restaurant_id, v_actor_id,
        CASE WHEN p_access_status = 'suspended'
             THEN 'employee.access_suspended'
             ELSE 'employee.access_reactivated' END,
        'employees', 'restaurant_members', p_membership_id,
        jsonb_build_object('access_status', v_membership.access_status),
        jsonb_build_object('access_status', p_access_status, 'reason', TRIM(p_reason))
    );
    RETURN p_membership_id;
END;
$$;

-- Keep termination reason in audit history, not in employee-readable notes.
CREATE OR REPLACE FUNCTION public.terminate_employee(
    p_membership_id UUID,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_membership public.restaurant_members%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();
    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Termination reason is required.';
    END IF;

    SELECT rm.* INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id AND rm.assignment_status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;
    IF v_membership.user_id = v_actor_id THEN
        RAISE EXCEPTION 'Owner cannot terminate their own employee assignment.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;

    UPDATE public.restaurant_members
    SET assignment_status = 'terminated',
        access_status = 'suspended',
        ended_at = v_now,
        updated_at = v_now
    WHERE id = p_membership_id;

    INSERT INTO public.audit_logs (
        restaurant_id, actor_id, action, module, entity_type, entity_id,
        old_values, new_values
    )
    VALUES (
        v_membership.restaurant_id, v_actor_id, 'employee.terminated',
        'employees', 'restaurant_members', p_membership_id,
        jsonb_build_object(
            'assignment_status', v_membership.assignment_status,
            'access_status', v_membership.access_status,
            'ended_at', v_membership.ended_at
        ),
        jsonb_build_object(
            'assignment_status', 'terminated',
            'access_status', 'suspended',
            'ended_at', v_now,
            'reason', TRIM(p_reason)
        )
    );
    RETURN p_membership_id;
END;
$$;

-- Internal trigger functions are not direct client APIs.
REVOKE ALL ON FUNCTION public.prevent_owner_only_role_permission() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_owner_only_permission_override() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_active_membership_override() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_user_email_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_invalid_owner_only_permission_update() FROM PUBLIC, anon, authenticated;
;
