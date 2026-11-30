-- Restoku initial schema migration (reviewed)

-- =========================================
-- EXTENSIONS
-- =========================================

CREATE EXTENSION IF NOT EXISTS pgcrypto
WITH SCHEMA extensions;



-- =========================================
-- RESTOKU DATABASE
-- INITIAL SCHEMA
-- =========================================

-- 1. USER PROFILES
CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id)
        ON DELETE CASCADE,

    full_name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT,

    avatar_url TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can view their own profile
CREATE POLICY "Users can view own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

-- Users can update their own profile
CREATE POLICY "Users can update own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));



-- =========================================
-- 2. RESTAURANTS
-- =========================================

CREATE TABLE public.restaurants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    owner_id UUID NOT NULL REFERENCES public.profiles(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,

    description TEXT,
    logo_url TEXT,

    phone TEXT,
    email TEXT,

    address TEXT,
    city TEXT,
    province TEXT,
    postal_code TEXT,
    country TEXT DEFAULT 'Indonesia',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;

-- Owner can view restaurants they own
CREATE POLICY "Owners can view their restaurants"
ON public.restaurants
FOR SELECT
TO authenticated
USING (
    owner_id = (SELECT auth.uid())
);

-- Owner can create restaurants under their ownership
CREATE POLICY "Owners can create restaurants"
ON public.restaurants
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = (SELECT auth.uid())
);

-- Owner can update restaurants they own
CREATE POLICY "Owners can update their restaurants"
ON public.restaurants
FOR UPDATE
TO authenticated
USING (
    owner_id = (SELECT auth.uid())
)
WITH CHECK (
    owner_id = (SELECT auth.uid())
);





-- =========================================
-- 3. RESTAURANT MEMBERS
-- Employee assignment and transfer history
-- =========================================

CREATE TABLE public.restaurant_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE RESTRICT,

    assigned_by UUID
        REFERENCES public.profiles(id),

    assignment_status TEXT NOT NULL DEFAULT 'active'
        CHECK (
            assignment_status IN (
                'active',
                'transferred',
                'terminated'
            )
        ),

    access_status TEXT NOT NULL DEFAULT 'enabled'
        CHECK (
            access_status IN (
                'enabled',
                'suspended'
            )
        ),

    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT valid_membership_dates
        CHECK (
            ended_at IS NULL OR ended_at >= joined_at
        )
);

-- One employee can only have ONE active assignment
-- across all restaurants.
CREATE UNIQUE INDEX unique_active_restaurant_per_employee
ON public.restaurant_members (user_id)
WHERE assignment_status = 'active';

-- Useful indexes
CREATE INDEX idx_restaurant_members_restaurant
ON public.restaurant_members (restaurant_id);

CREATE INDEX idx_restaurant_members_user
ON public.restaurant_members (user_id);

-- Enable Row Level Security
ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;

-- Employees can view their own assignment history.
-- Owners can view members of restaurants they own.
CREATE POLICY "Employees and owners can view memberships"
ON public.restaurant_members
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = restaurant_members.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);


-- =========================================
-- 4. ROLES
-- Restaurant-specific role definitions
-- =========================================


CREATE TABLE public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES public.profiles(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_role_name_per_restaurant
        UNIQUE (restaurant_id, name),

    CONSTRAINT unique_role_id_restaurant
        UNIQUE (id, restaurant_id)
);


-- =========================================
-- LINK RESTAURANT MEMBERS TO ROLES
-- =========================================

ALTER TABLE public.restaurant_members
ADD COLUMN role_id UUID;

ALTER TABLE public.restaurant_members
ADD CONSTRAINT fk_membership_role_same_restaurant
FOREIGN KEY (role_id, restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;

-- Index
CREATE INDEX idx_roles_restaurant
ON public.roles (restaurant_id);

-- Enable Row Level Security
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

-- Owners can view roles in their restaurants
CREATE POLICY "Owners can view restaurant roles"
ON public.roles
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = roles.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Owners can create roles
CREATE POLICY "Owners can create restaurant roles"
ON public.roles
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = roles.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
    AND created_by = (SELECT auth.uid())
);

-- Owners can update roles
CREATE POLICY "Owners can update restaurant roles"
ON public.roles
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = roles.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = roles.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);






-- =========================================
-- 5. PERMISSIONS
-- Available system permissions
-- =========================================

CREATE TABLE public.permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,

    module TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;

-- Authenticated users can view available permissions.
CREATE POLICY "Authenticated users can view permissions"
ON public.permissions
FOR SELECT
TO authenticated
USING (TRUE);







-- =========================================
-- 6. ROLE PERMISSIONS
-- Permissions assigned to restaurant roles
-- =========================================

CREATE TABLE public.role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE CASCADE,

    permission_id UUID NOT NULL
        REFERENCES public.permissions(id)
        ON DELETE RESTRICT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_role_permission
        UNIQUE (role_id, permission_id)
);

-- Useful indexes
CREATE INDEX idx_role_permissions_role
ON public.role_permissions (role_id);

CREATE INDEX idx_role_permissions_permission
ON public.role_permissions (permission_id);


-- Mark permissions reserved for restaurant owners
ALTER TABLE public.permissions
ADD COLUMN is_owner_only BOOLEAN NOT NULL DEFAULT FALSE;


-- Enable Row Level Security
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- Owners can view permissions assigned to their restaurant roles
CREATE POLICY "Owners can view role permissions"
ON public.role_permissions
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.roles ro
        JOIN public.restaurants r
            ON r.id = ro.restaurant_id
        WHERE ro.id = role_permissions.role_id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Owners can assign permissions to their restaurant roles
CREATE POLICY "Owners can assign role permissions"
ON public.role_permissions
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.roles ro
        JOIN public.restaurants r
            ON r.id = ro.restaurant_id
        WHERE ro.id = role_permissions.role_id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Owners can remove permissions from their restaurant roles
CREATE POLICY "Owners can remove role permissions"
ON public.role_permissions
FOR DELETE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.roles ro
        JOIN public.restaurants r
            ON r.id = ro.restaurant_id
        WHERE ro.id = role_permissions.role_id
          AND r.owner_id = (SELECT auth.uid())
    )
);








-- =========================================
-- 7. MEMBER PERMISSION OVERRIDES
-- Individual permission exceptions
-- =========================================

CREATE TABLE public.member_permission_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    membership_id UUID NOT NULL
        REFERENCES public.restaurant_members(id)
        ON DELETE CASCADE,

    permission_id UUID NOT NULL
        REFERENCES public.permissions(id)
        ON DELETE RESTRICT,

    is_allowed BOOLEAN NOT NULL,

    created_by UUID
        REFERENCES public.profiles(id),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT unique_member_permission_override
        UNIQUE (membership_id, permission_id)
);

-- Useful indexes
CREATE INDEX idx_member_permission_overrides_membership
ON public.member_permission_overrides (membership_id);

CREATE INDEX idx_member_permission_overrides_permission
ON public.member_permission_overrides (permission_id);

-- Enable Row Level Security
ALTER TABLE public.member_permission_overrides ENABLE ROW LEVEL SECURITY;

-- Owners can view overrides in their restaurants
CREATE POLICY "Owners can view member permission overrides"
ON public.member_permission_overrides
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = member_permission_overrides.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Owners can create overrides
CREATE POLICY "Owners can create member permission overrides"
ON public.member_permission_overrides
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = member_permission_overrides.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
    AND created_by = (SELECT auth.uid())
);

-- Owners can update overrides
CREATE POLICY "Owners can update member permission overrides"
ON public.member_permission_overrides
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = member_permission_overrides.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = member_permission_overrides.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
);

-- Owners can delete overrides
CREATE POLICY "Owners can delete member permission overrides"
ON public.member_permission_overrides
FOR DELETE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = member_permission_overrides.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
);








-- =========================================
-- 8. EMPLOYEE INVITATIONS
-- Invitations to join a restaurant
-- =========================================

CREATE TABLE public.employee_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    email TEXT NOT NULL,

    role_id UUID
        REFERENCES public.roles(id)
        ON DELETE RESTRICT,

    invited_by UUID NOT NULL
        REFERENCES public.profiles(id),

    token_hash TEXT NOT NULL UNIQUE,

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'accepted',
                'expired',
                'revoked'
            )
        ),

    expires_at TIMESTAMPTZ NOT NULL,

    accepted_by UUID
        REFERENCES public.profiles(id),

    accepted_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Useful indexes
CREATE INDEX idx_employee_invitations_restaurant
ON public.employee_invitations (restaurant_id);

CREATE INDEX idx_employee_invitations_email
ON public.employee_invitations (LOWER(email));

-- Only one pending invitation per email per restaurant
CREATE UNIQUE INDEX unique_pending_invitation_per_restaurant
ON public.employee_invitations (restaurant_id, LOWER(email))
WHERE status = 'pending';

-- Enable Row Level Security
ALTER TABLE public.employee_invitations ENABLE ROW LEVEL SECURITY;

-- Owners can view invitations for their restaurants
CREATE POLICY "Owners can view employee invitations"
ON public.employee_invitations
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = employee_invitations.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);


-- Owners can create invitations using active roles
DROP POLICY IF EXISTS "Owners can create employee invitations"
ON public.employee_invitations;








-- =========================================
-- 9. EMPLOYEE TRANSFER HISTORY
-- Historical employee transfers
-- =========================================

CREATE TABLE public.employee_transfer_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    employee_id UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE RESTRICT,

    from_membership_id UUID NOT NULL
        REFERENCES public.restaurant_members(id)
        ON DELETE RESTRICT,

    to_membership_id UUID NOT NULL
        REFERENCES public.restaurant_members(id)
        ON DELETE RESTRICT,

    from_restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    to_restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    from_role_id UUID
        REFERENCES public.roles(id)
        ON DELETE RESTRICT,

    to_role_id UUID
        REFERENCES public.roles(id)
        ON DELETE RESTRICT,

    transferred_by UUID NOT NULL
        REFERENCES public.profiles(id),

    reason TEXT,

    transferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT different_transfer_restaurants
        CHECK (from_restaurant_id <> to_restaurant_id),

    CONSTRAINT different_transfer_memberships
        CHECK (from_membership_id <> to_membership_id)
);

-- Useful indexes
CREATE INDEX idx_employee_transfer_employee
ON public.employee_transfer_history (employee_id);

CREATE INDEX idx_employee_transfer_from_restaurant
ON public.employee_transfer_history (from_restaurant_id);

CREATE INDEX idx_employee_transfer_to_restaurant
ON public.employee_transfer_history (to_restaurant_id);

CREATE INDEX idx_employee_transfer_date
ON public.employee_transfer_history (transferred_at DESC);

-- Enable Row Level Security
ALTER TABLE public.employee_transfer_history ENABLE ROW LEVEL SECURITY;

-- Owners can view transfer history involving their restaurants.
CREATE POLICY "Owners can view employee transfer history"
ON public.employee_transfer_history
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = employee_transfer_history.from_restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
    OR EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = employee_transfer_history.to_restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);







-- =========================================
-- 10. AUDIT LOGS
-- Record important system activities
-- =========================================

CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    actor_id UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    action TEXT NOT NULL,

    module TEXT NOT NULL,

    entity_type TEXT,
    entity_id UUID,

    old_values JSONB,
    new_values JSONB,

    ip_address INET,
    user_agent TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Useful indexes
CREATE INDEX idx_audit_logs_restaurant
ON public.audit_logs (restaurant_id);

CREATE INDEX idx_audit_logs_actor
ON public.audit_logs (actor_id);

CREATE INDEX idx_audit_logs_action
ON public.audit_logs (action);

CREATE INDEX idx_audit_logs_created_at
ON public.audit_logs (created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Owners can view audit logs in their restaurants.
CREATE POLICY "Owners can view restaurant audit logs"
ON public.audit_logs
FOR SELECT
TO authenticated
USING (
    restaurant_id IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = audit_logs.restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    )
);






-- =========================================
-- 11. EMPLOYEE ROLE HISTORY
-- Historical role changes within assignments
-- =========================================

CREATE TABLE public.employee_role_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    membership_id UUID NOT NULL
        REFERENCES public.restaurant_members(id)
        ON DELETE RESTRICT,

    previous_role_id UUID
        REFERENCES public.roles(id)
        ON DELETE RESTRICT,

    new_role_id UUID NOT NULL
        REFERENCES public.roles(id)
        ON DELETE RESTRICT,

    changed_by UUID NOT NULL
        REFERENCES public.profiles(id),

    reason TEXT,

    effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT different_roles
        CHECK (
            previous_role_id IS NULL
            OR previous_role_id <> new_role_id
        )
);

-- Useful indexes
CREATE INDEX idx_employee_role_history_membership
ON public.employee_role_history (membership_id);

CREATE INDEX idx_employee_role_history_date
ON public.employee_role_history (effective_at DESC);

-- Enable Row Level Security
ALTER TABLE public.employee_role_history ENABLE ROW LEVEL SECURITY;

-- Owners can view role history in their restaurants.
CREATE POLICY "Owners can view employee role history"
ON public.employee_role_history
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        JOIN public.restaurants r
            ON r.id = rm.restaurant_id
        WHERE rm.id = employee_role_history.membership_id
          AND r.owner_id = (SELECT auth.uid())
    )
);





-- =========================================
-- 12. INVITATION ROLE RESTAURANT VALIDATION
-- Ensure invitation role belongs to its restaurant
-- =========================================

ALTER TABLE public.employee_invitations
DROP CONSTRAINT employee_invitations_role_id_fkey;

ALTER TABLE public.employee_invitations
ADD CONSTRAINT fk_invitation_role_same_restaurant
FOREIGN KEY (role_id, restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;




-- =========================================
-- 13. ROLE HISTORY RESTAURANT VALIDATION
-- =========================================

-- Allow membership references to include restaurant_id
ALTER TABLE public.restaurant_members
ADD CONSTRAINT unique_membership_id_restaurant
UNIQUE (id, restaurant_id);

-- Store the restaurant associated with the role change
ALTER TABLE public.employee_role_history
ADD COLUMN restaurant_id UUID NOT NULL
REFERENCES public.restaurants(id)
ON DELETE RESTRICT;

-- Replace single-column foreign keys with
-- restaurant-scoped composite foreign keys.
ALTER TABLE public.employee_role_history
DROP CONSTRAINT employee_role_history_membership_id_fkey;

ALTER TABLE public.employee_role_history
DROP CONSTRAINT employee_role_history_previous_role_id_fkey;

ALTER TABLE public.employee_role_history
DROP CONSTRAINT employee_role_history_new_role_id_fkey;

ALTER TABLE public.employee_role_history
ADD CONSTRAINT fk_role_history_membership_restaurant
FOREIGN KEY (membership_id, restaurant_id)
REFERENCES public.restaurant_members (id, restaurant_id)
ON DELETE RESTRICT;

ALTER TABLE public.employee_role_history
ADD CONSTRAINT fk_role_history_previous_role_restaurant
FOREIGN KEY (previous_role_id, restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;

ALTER TABLE public.employee_role_history
ADD CONSTRAINT fk_role_history_new_role_restaurant
FOREIGN KEY (new_role_id, restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;





-- =========================================
-- 14. TRANSFER HISTORY VALIDATION
-- Ensure transfer records belong to the correct employee
-- =========================================

-- Allow membership references to include employee identity
ALTER TABLE public.restaurant_members
ADD CONSTRAINT unique_membership_employee_restaurant
UNIQUE (id, user_id, restaurant_id);

-- Remove previous single-column membership foreign keys
ALTER TABLE public.employee_transfer_history
DROP CONSTRAINT employee_transfer_history_from_membership_id_fkey;

ALTER TABLE public.employee_transfer_history
DROP CONSTRAINT employee_transfer_history_to_membership_id_fkey;

-- Validate source assignment, employee, and restaurant
ALTER TABLE public.employee_transfer_history
ADD CONSTRAINT fk_transfer_source_membership
FOREIGN KEY (
    from_membership_id,
    employee_id,
    from_restaurant_id
)
REFERENCES public.restaurant_members (
    id,
    user_id,
    restaurant_id
)
ON DELETE RESTRICT;

-- Validate destination assignment, employee, and restaurant
ALTER TABLE public.employee_transfer_history
ADD CONSTRAINT fk_transfer_destination_membership
FOREIGN KEY (
    to_membership_id,
    employee_id,
    to_restaurant_id
)
REFERENCES public.restaurant_members (
    id,
    user_id,
    restaurant_id
)
ON DELETE RESTRICT;

-- Validate source role belongs to source restaurant
ALTER TABLE public.employee_transfer_history
DROP CONSTRAINT employee_transfer_history_from_role_id_fkey;

ALTER TABLE public.employee_transfer_history
ADD CONSTRAINT fk_transfer_source_role
FOREIGN KEY (from_role_id, from_restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;

-- Validate destination role belongs to destination restaurant
ALTER TABLE public.employee_transfer_history
DROP CONSTRAINT employee_transfer_history_to_role_id_fkey;

ALTER TABLE public.employee_transfer_history
ADD CONSTRAINT fk_transfer_destination_role
FOREIGN KEY (to_role_id, to_restaurant_id)
REFERENCES public.roles (id, restaurant_id)
ON DELETE RESTRICT;




-- =========================================
-- 15. EMPLOYEES CAN VIEW THEIR OWN ACTIVE ROLE
-- =========================================

CREATE POLICY "Employees can view their assigned role"
ON public.roles
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        WHERE rm.role_id = roles.id
          AND rm.restaurant_id = roles.restaurant_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
    )
);




-- =========================================
-- 16. EMPLOYEES CAN VIEW THEIR ROLE PERMISSIONS
-- =========================================

CREATE POLICY "Employees can view their assigned role permissions"
ON public.role_permissions
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.roles r
        JOIN public.restaurant_members rm
            ON rm.role_id = r.id
           AND rm.restaurant_id = r.restaurant_id
        WHERE r.id = role_permissions.role_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
    )
);





-- =========================================
-- 17. EMPLOYEES CAN VIEW THEIR OWN PERMISSION OVERRIDES
-- =========================================

CREATE POLICY "Employees can view their own permission overrides"
ON public.member_permission_overrides
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        WHERE rm.id = member_permission_overrides.membership_id
          AND rm.user_id = (SELECT auth.uid())
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
    )
);






-- =========================================
-- 19. PREVENT OWNER-ONLY PERMISSIONS IN ROLES
-- =========================================

CREATE OR REPLACE FUNCTION public.prevent_owner_only_role_permission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.permissions p
        WHERE p.id = NEW.permission_id
          AND p.is_owner_only = TRUE
    ) THEN
        RAISE EXCEPTION
            'Owner-only permissions cannot be assigned to employee roles.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_owner_only_role_permission
BEFORE INSERT OR UPDATE
ON public.role_permissions
FOR EACH ROW
EXECUTE FUNCTION public.prevent_owner_only_role_permission();




-- =========================================
-- 20. PREVENT OWNER-ONLY PERMISSION OVERRIDES
-- =========================================

CREATE OR REPLACE FUNCTION public.prevent_owner_only_permission_override()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.permissions p
        WHERE p.id = NEW.permission_id
          AND p.is_owner_only = TRUE
    ) THEN
        RAISE EXCEPTION
            'Owner-only permissions cannot be assigned through employee overrides.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_owner_only_permission_override
BEFORE INSERT OR UPDATE
ON public.member_permission_overrides
FOR EACH ROW
EXECUTE FUNCTION public.prevent_owner_only_permission_override();




-- =========================================
-- 21. ENFORCE MEMBERSHIP STATUS AND END DATE
-- =========================================

ALTER TABLE public.restaurant_members
ADD CONSTRAINT valid_assignment_end_date
CHECK (
    (
        assignment_status = 'active'
        AND ended_at IS NULL
    )
    OR
    (
        assignment_status IN ('transferred', 'terminated')
        AND ended_at IS NOT NULL
    )
);



-- =========================================
-- 22. REQUIRE A ROLE FOR EVERY MEMBERSHIP
-- =========================================

ALTER TABLE public.restaurant_members
ALTER COLUMN role_id SET NOT NULL;





-- =========================================
-- 23. VALIDATE ACTIVE MEMBERSHIP FOR OVERRIDES
-- =========================================

CREATE OR REPLACE FUNCTION public.validate_active_membership_override()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        WHERE rm.id = NEW.membership_id
          AND rm.assignment_status = 'active'
          AND rm.access_status = 'enabled'
    ) THEN
        RAISE EXCEPTION
            'Permission overrides require an active and enabled employee assignment.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_active_membership_override
BEFORE INSERT OR UPDATE
ON public.member_permission_overrides
FOR EACH ROW
EXECUTE FUNCTION public.validate_active_membership_override();




-- =========================================
-- 24. AUTO CREATE USER PROFILE
-- =========================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name,
        email
    )
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
            NULLIF(NEW.raw_user_meta_data ->> 'name', ''),
            split_part(COALESCE(NEW.email, ''), '@', 1),
            'User'
        ),
        NEW.email
    );

    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();





-- =========================================
-- 25. SYNC PROFILE EMAIL WITH AUTH
-- =========================================

CREATE OR REPLACE FUNCTION public.handle_user_email_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.email IS DISTINCT FROM OLD.email THEN
        UPDATE public.profiles
        SET
            email = NEW.email,
            updated_at = NOW()
        WHERE id = NEW.id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_email_updated
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_user_email_update();




-- =========================================
-- 26. AUTOMATIC UPDATED_AT TIMESTAMPS
-- =========================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Profiles
CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Restaurants
CREATE TRIGGER trg_restaurants_updated_at
BEFORE UPDATE ON public.restaurants
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Restaurant members
CREATE TRIGGER trg_restaurant_members_updated_at
BEFORE UPDATE ON public.restaurant_members
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Roles
CREATE TRIGGER trg_roles_updated_at
BEFORE UPDATE ON public.roles
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Member permission overrides
CREATE TRIGGER trg_member_permission_overrides_updated_at
BEFORE UPDATE ON public.member_permission_overrides
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Employee invitations
CREATE TRIGGER trg_employee_invitations_updated_at
BEFORE UPDATE ON public.employee_invitations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();






-- =========================================
-- 27. ATOMIC EMPLOYEE TRANSFER FUNCTION
-- =========================================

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
    -- Identify the authenticated Owner
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Validate mandatory transfer reason
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Transfer reason is required.';
    END IF;

    -- Lock the employee's current active assignment
    SELECT rm.*
    INTO v_membership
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

    -- Prevent transfer to the same restaurant
    IF v_membership.restaurant_id = p_to_restaurant_id THEN
        RAISE EXCEPTION 'Destination must be a different restaurant.';
    END IF;

    -- Verify source restaurant ownership
    SELECT r.owner_id
    INTO v_source_owner
    FROM public.restaurants r
    WHERE r.id = v_membership.restaurant_id
      AND r.is_active = TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Source restaurant is unavailable.';
    END IF;

    -- Verify destination restaurant ownership
    SELECT r.owner_id
    INTO v_destination_owner
    FROM public.restaurants r
    WHERE r.id = p_to_restaurant_id
      AND r.is_active = TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Destination restaurant is unavailable.';
    END IF;

    -- Both restaurants must belong to the authenticated Owner
    IF v_source_owner <> v_actor_id
       OR v_destination_owner <> v_actor_id THEN
        RAISE EXCEPTION 'You must own both restaurants to transfer this employee.';
    END IF;

    -- Validate destination role
    IF NOT EXISTS (
        SELECT 1
        FROM public.roles ro
        WHERE ro.id = p_to_role_id
          AND ro.restaurant_id = p_to_restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invalid or inactive destination role.';
    END IF;

    -- End the previous assignment
    UPDATE public.restaurant_members
    SET
        assignment_status = 'transferred',
        ended_at = v_now,
        updated_at = v_now
    WHERE id = v_membership.id;

    -- Create the new assignment
    INSERT INTO public.restaurant_members (
        restaurant_id,
        user_id,
        assigned_by,
        role_id,
        assignment_status,
        access_status,
        joined_at
    )
    VALUES (
        p_to_restaurant_id,
        p_employee_id,
        v_actor_id,
        p_to_role_id,
        'active',
        'enabled',
        v_now
    )
    RETURNING id INTO v_new_membership_id;

    -- Record transfer history
    INSERT INTO public.employee_transfer_history (
        employee_id,
        from_membership_id,
        to_membership_id,
        from_restaurant_id,
        to_restaurant_id,
        from_role_id,
        to_role_id,
        transferred_by,
        reason,
        transferred_at
    )
    VALUES (
        p_employee_id,
        v_membership.id,
        v_new_membership_id,
        v_membership.restaurant_id,
        p_to_restaurant_id,
        v_membership.role_id,
        p_to_role_id,
        v_actor_id,
        TRIM(p_reason),
        v_now
    );

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        old_values,
        new_values
    )
    VALUES (
        v_membership.restaurant_id,
        v_actor_id,
        'employee.transferred',
        'employees',
        'restaurant_members',
        v_new_membership_id,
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

-- Restrict function execution
REVOKE ALL ON FUNCTION public.transfer_employee(
    UUID, UUID, UUID, TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.transfer_employee(
    UUID, UUID, UUID, TEXT
) FROM anon;

GRANT EXECUTE ON FUNCTION public.transfer_employee(
    UUID, UUID, UUID, TEXT
) TO authenticated;




-- =========================================
-- 28. ATOMIC EMPLOYEE ROLE CHANGE FUNCTION
-- =========================================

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
    -- Identify authenticated Owner
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Validate mandatory reason
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Role change reason is required.';
    END IF;

    -- Lock active membership
    SELECT rm.*
    INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id
      AND rm.assignment_status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;

    IF v_membership.access_status <> 'enabled' THEN
        RAISE EXCEPTION 'Employee access is suspended.';
    END IF;

    -- Verify restaurant ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;

    -- Validate new role
    IF NOT EXISTS (
        SELECT 1
        FROM public.roles ro
        WHERE ro.id = p_new_role_id
          AND ro.restaurant_id = v_membership.restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invalid or inactive role for this restaurant.';
    END IF;

    v_old_role_id := v_membership.role_id;

    -- Prevent unnecessary role changes
    IF v_old_role_id = p_new_role_id THEN
        RAISE EXCEPTION 'Employee already has this role.';
    END IF;

    -- Update current assignment
    UPDATE public.restaurant_members
    SET
        role_id = p_new_role_id,
        updated_at = v_now
    WHERE id = p_membership_id;

    -- Record role history
    INSERT INTO public.employee_role_history (
        membership_id,
        restaurant_id,
        previous_role_id,
        new_role_id,
        changed_by,
        reason,
        effective_at
    )
    VALUES (
        p_membership_id,
        v_membership.restaurant_id,
        v_old_role_id,
        p_new_role_id,
        v_actor_id,
        TRIM(p_reason),
        v_now
    );

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        old_values,
        new_values
    )
    VALUES (
        v_membership.restaurant_id,
        v_actor_id,
        'employee.role_changed',
        'employees',
        'restaurant_members',
        p_membership_id,
        jsonb_build_object(
            'role_id', v_old_role_id
        ),
        jsonb_build_object(
            'role_id', p_new_role_id,
            'reason', TRIM(p_reason)
        )
    );

    RETURN p_membership_id;
END;
$$;

-- Restrict function execution
REVOKE ALL ON FUNCTION public.change_employee_role(
    UUID, UUID, TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.change_employee_role(
    UUID, UUID, TEXT
) FROM anon;

GRANT EXECUTE ON FUNCTION public.change_employee_role(
    UUID, UUID, TEXT
) TO authenticated;




-- =========================================
-- 29. ACCEPT EMPLOYEE INVITATION FUNCTION
-- =========================================

CREATE OR REPLACE FUNCTION public.accept_employee_invitation(
    p_token_hash TEXT
)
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
    -- Identify authenticated employee
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_token_hash IS NULL OR LENGTH(TRIM(p_token_hash)) = 0 THEN
        RAISE EXCEPTION 'Invitation token is required.';
    END IF;

    -- Get authenticated user's verified email
    SELECT u.email, u.email_confirmed_at
    INTO v_user_email, v_email_confirmed_at
    FROM auth.users u
    WHERE u.id = v_actor_id;

    IF NOT FOUND OR v_user_email IS NULL THEN
        RAISE EXCEPTION 'Authenticated user email not found.';
    END IF;

    IF v_email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Email verification is required.';
    END IF;

    -- Lock invitation to prevent duplicate acceptance
    SELECT ei.*
    INTO v_invitation
    FROM public.employee_invitations ei
    WHERE ei.token_hash = p_token_hash
      AND ei.status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation is invalid or no longer pending.';
    END IF;

    -- Validate invitation expiration
    IF v_invitation.expires_at <= v_now THEN
        RAISE EXCEPTION 'Invitation has expired.';
    END IF;

    -- Validate invited email
    IF LOWER(TRIM(v_invitation.email))
       <> LOWER(TRIM(v_user_email)) THEN
        RAISE EXCEPTION 'Account email does not match invitation email.';
    END IF;

    -- Validate restaurant and current ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = v_invitation.restaurant_id
          AND r.owner_id = v_invitation.invited_by
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Inviting restaurant is unavailable.';
    END IF;

    -- Validate assigned role
    IF v_invitation.role_id IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.roles ro
        WHERE ro.id = v_invitation.role_id
          AND ro.restaurant_id = v_invitation.restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invitation role is unavailable.';
    END IF;

    -- Ensure employee has no other active assignment
    IF EXISTS (
        SELECT 1
        FROM public.restaurant_members rm
        WHERE rm.user_id = v_actor_id
          AND rm.assignment_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Employee already has an active restaurant assignment.';
    END IF;

    -- Create employee assignment
    INSERT INTO public.restaurant_members (
        restaurant_id,
        user_id,
        assigned_by,
        role_id,
        assignment_status,
        access_status,
        joined_at
    )
    VALUES (
        v_invitation.restaurant_id,
        v_actor_id,
        v_invitation.invited_by,
        v_invitation.role_id,
        'active',
        'enabled',
        v_now
    )
    RETURNING id INTO v_new_membership_id;

    -- Mark invitation as accepted
    UPDATE public.employee_invitations
    SET
        status = 'accepted',
        accepted_by = v_actor_id,
        accepted_at = v_now,
        updated_at = v_now
    WHERE id = v_invitation.id;

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        new_values
    )
    VALUES (
        v_invitation.restaurant_id,
        v_actor_id,
        'employee.invitation_accepted',
        'employees',
        'restaurant_members',
        v_new_membership_id,
        jsonb_build_object(
            'membership_id', v_new_membership_id,
            'invitation_id', v_invitation.id,
            'role_id', v_invitation.role_id
        )
    );

    RETURN v_new_membership_id;
END;
$$;

-- Restrict function execution
REVOKE ALL ON FUNCTION public.accept_employee_invitation(TEXT)
FROM PUBLIC;

REVOKE ALL ON FUNCTION public.accept_employee_invitation(TEXT)
FROM anon;

GRANT EXECUTE ON FUNCTION public.accept_employee_invitation(TEXT)
TO authenticated;




-- =========================================
-- 30. CREATE EMPLOYEE INVITATION FUNCTION
-- =========================================

CREATE OR REPLACE FUNCTION public.expire_old_employee_invitations(
    p_restaurant_id UUID,
    p_email TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.employee_invitations
    SET
        status = 'expired',
        updated_at = NOW()
    WHERE restaurant_id = p_restaurant_id
      AND LOWER(email) = LOWER(TRIM(p_email))
      AND status = 'pending'
      AND expires_at <= NOW();
END;
$$;


REVOKE ALL ON FUNCTION
public.expire_old_employee_invitations(UUID, TEXT)
FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public.create_employee_invitation(
    p_restaurant_id UUID,
    p_email TEXT,
    p_role_id UUID
)
RETURNS TABLE (
    invitation_id UUID,
    invitation_token TEXT,
    expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_token TEXT;
    v_token_hash TEXT;
    v_invitation_id UUID;
    v_expires_at TIMESTAMPTZ;
BEGIN
    -- Identify authenticated Owner
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Validate email
    IF p_email IS NULL OR LENGTH(TRIM(p_email)) = 0 THEN
        RAISE EXCEPTION 'Employee email is required.';
    END IF;

    -- Verify restaurant ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = p_restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;


    -- Expire previous invitations for this email
    PERFORM public.expire_old_employee_invitations(
        p_restaurant_id,
        p_email
    );

    -- Validate role
    IF NOT EXISTS (
        SELECT 1
        FROM public.roles ro
        WHERE ro.id = p_role_id
          AND ro.restaurant_id = p_restaurant_id
          AND ro.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Invalid or inactive restaurant role.';
    END IF;

    -- Generate secure random invitation token
    v_token := encode(
        extensions.gen_random_bytes(32),
        'hex'
    );

    -- Store only SHA-256 hash
    v_token_hash := encode(
        extensions.digest(
            convert_to(v_token, 'UTF8'),
            'sha256'
        ),
        'hex'
    );

    -- Set invitation expiry (72 hours)
    v_expires_at := NOW() + INTERVAL '72 hours';

    -- Create invitation
    INSERT INTO public.employee_invitations (
        restaurant_id,
        email,
        role_id,
        invited_by,
        token_hash,
        status,
        expires_at
    )
    VALUES (
        p_restaurant_id,
        LOWER(TRIM(p_email)),
        p_role_id,
        v_actor_id,
        v_token_hash,
        'pending',
        v_expires_at
    )
    RETURNING id INTO v_invitation_id;

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        new_values
    )
    VALUES (
        p_restaurant_id,
        v_actor_id,
        'employee.invitation_created',
        'employees',
        'employee_invitations',
        v_invitation_id,
        jsonb_build_object(
            'email', LOWER(TRIM(p_email)),
            'role_id', p_role_id,
            'expires_at', v_expires_at
        )
    );

    -- Return raw token only once
    RETURN QUERY
    SELECT
        v_invitation_id,
        v_token,
        v_expires_at;
END;
$$;

-- Restrict function execution
REVOKE ALL ON FUNCTION public.create_employee_invitation(
    UUID, TEXT, UUID
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.create_employee_invitation(
    UUID, TEXT, UUID
) FROM anon;

GRANT EXECUTE ON FUNCTION public.create_employee_invitation(
    UUID, TEXT, UUID
) TO authenticated;




-- =========================================
-- 31. REVOKE EMPLOYEE INVITATION FUNCTION
-- =========================================

CREATE OR REPLACE FUNCTION public.revoke_employee_invitation(
    p_invitation_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_actor_id UUID;
    v_invitation public.employee_invitations%ROWTYPE;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    v_actor_id := auth.uid();

    IF v_actor_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    -- Lock invitation
    SELECT ei.*
    INTO v_invitation
    FROM public.employee_invitations ei
    WHERE ei.id = p_invitation_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation not found.';
    END IF;

    -- Verify restaurant ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = v_invitation.restaurant_id
          AND r.owner_id = v_actor_id
    ) THEN
        RAISE EXCEPTION 'You do not own this invitation restaurant.';
    END IF;

    -- Only pending invitations can be revoked
    IF v_invitation.status <> 'pending' THEN
        RAISE EXCEPTION 'Only pending invitations can be revoked.';
    END IF;

    UPDATE public.employee_invitations
    SET
        status = 'revoked',
        updated_at = v_now
    WHERE id = p_invitation_id;

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        old_values,
        new_values
    )
    VALUES (
        v_invitation.restaurant_id,
        v_actor_id,
        'employee.invitation_revoked',
        'employees',
        'employee_invitations',
        p_invitation_id,
        jsonb_build_object(
            'status', v_invitation.status
        ),
        jsonb_build_object(
            'status', 'revoked'
        )
    );

    RETURN p_invitation_id;
END;
$$;

-- Restrict function execution
REVOKE ALL ON FUNCTION public.revoke_employee_invitation(
    UUID
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.revoke_employee_invitation(
    UUID
) FROM anon;

GRANT EXECUTE ON FUNCTION public.revoke_employee_invitation(
    UUID
) TO authenticated;





-- =========================================
-- 32. UPDATE EMPLOYEE ACCESS STATUS FUNCTION
-- =========================================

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

    -- Validate target status
    IF p_access_status NOT IN ('enabled', 'suspended') THEN
        RAISE EXCEPTION 'Invalid employee access status.';
    END IF;

    -- Require reason
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Access status change reason is required.';
    END IF;

    -- Lock active assignment
    SELECT rm.*
    INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id
      AND rm.assignment_status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;

    -- Verify restaurant ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;

    -- Prevent unnecessary updates
    IF v_membership.access_status = p_access_status THEN
        RAISE EXCEPTION 'Employee already has this access status.';
    END IF;

    -- Update access status
    UPDATE public.restaurant_members
    SET
        access_status = p_access_status,
        updated_at = v_now
    WHERE id = p_membership_id;

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        old_values,
        new_values
    )
    VALUES (
        v_membership.restaurant_id,
        v_actor_id,
        CASE
            WHEN p_access_status = 'suspended'
                THEN 'employee.access_suspended'
            ELSE 'employee.access_reactivated'
        END,
        'employees',
        'restaurant_members',
        p_membership_id,
        jsonb_build_object(
            'access_status', v_membership.access_status
        ),
        jsonb_build_object(
            'access_status', p_access_status,
            'reason', TRIM(p_reason)
        )
    );

    RETURN p_membership_id;
END;
$$;

-- Restrict function execution
REVOKE ALL ON FUNCTION public.set_employee_access_status(
    UUID, TEXT, TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.set_employee_access_status(
    UUID, TEXT, TEXT
) FROM anon;

GRANT EXECUTE ON FUNCTION public.set_employee_access_status(
    UUID, TEXT, TEXT
) TO authenticated;




-- =========================================
-- 33. TERMINATE EMPLOYEE FUNCTION
-- =========================================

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

    -- Validate mandatory reason
    IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) = 0 THEN
        RAISE EXCEPTION 'Termination reason is required.';
    END IF;

    -- Lock active assignment
    SELECT rm.*
    INTO v_membership
    FROM public.restaurant_members rm
    WHERE rm.id = p_membership_id
      AND rm.assignment_status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active employee assignment not found.';
    END IF;

    -- Verify restaurant ownership
    IF NOT EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = v_membership.restaurant_id
          AND r.owner_id = v_actor_id
          AND r.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'You do not own this active restaurant.';
    END IF;

    -- End employee assignment
    UPDATE public.restaurant_members
    SET
        assignment_status = 'terminated',
        access_status = 'suspended',
        ended_at = v_now,
        updated_at = v_now,
        notes = CASE
            WHEN NULLIF(TRIM(notes), '') IS NULL
                THEN TRIM(p_reason)
            ELSE notes || E'\nTermination reason: ' || TRIM(p_reason)
        END
    WHERE id = p_membership_id;

    -- Record audit log
    INSERT INTO public.audit_logs (
        restaurant_id,
        actor_id,
        action,
        module,
        entity_type,
        entity_id,
        old_values,
        new_values
    )
    VALUES (
        v_membership.restaurant_id,
        v_actor_id,
        'employee.terminated',
        'employees',
        'restaurant_members',
        p_membership_id,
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

-- Restrict function execution
REVOKE ALL ON FUNCTION public.terminate_employee(
    UUID, TEXT
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.terminate_employee(
    UUID, TEXT
) FROM anon;

GRANT EXECUTE ON FUNCTION public.terminate_employee(
    UUID, TEXT
) TO authenticated;




-- =========================================
-- PREVENT INVALID OWNER-ONLY PERMISSION UPDATE
-- =========================================

CREATE OR REPLACE FUNCTION public.prevent_invalid_owner_only_permission_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.is_owner_only = TRUE
       AND OLD.is_owner_only = FALSE
    THEN
        IF EXISTS (
            SELECT 1
            FROM public.role_permissions rp
            WHERE rp.permission_id = NEW.id
        ) OR EXISTS (
            SELECT 1
            FROM public.member_permission_overrides mpo
            WHERE mpo.permission_id = NEW.id
        ) THEN
            RAISE EXCEPTION
                'Cannot change permission to owner-only while employee role or member overrides still reference it.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_prevent_invalid_owner_only_permission_update
BEFORE UPDATE OF is_owner_only
ON public.permissions
FOR EACH ROW
EXECUTE FUNCTION public.prevent_invalid_owner_only_permission_update();



-- =========================================
-- ENFORCE HISTORY REASONS
-- =========================================

ALTER TABLE public.employee_transfer_history
ALTER COLUMN reason SET NOT NULL;

ALTER TABLE public.employee_role_history
ALTER COLUMN reason SET NOT NULL;;
