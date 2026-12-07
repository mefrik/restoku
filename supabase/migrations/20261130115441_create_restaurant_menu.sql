
-- =====================================================
-- RESTOKU: RESTAURANT MENU MANAGEMENT
-- =====================================================

-- =====================================================
-- 1. PERMISSIONS
-- =====================================================

INSERT INTO public.permissions (
    code,
    name,
    description,
    module,
    is_owner_only
)
VALUES
(
    'menu.view',
    'View Menu',
    'Melihat kategori, produk, varian, dan add-on.',
    'menu',
    FALSE
),
(
    'menu.create',
    'Create Menu',
    'Membuat kategori, produk, varian, dan add-on.',
    'menu',
    FALSE
),
(
    'menu.update',
    'Update Menu',
    'Mengubah kategori, produk, varian, dan add-on.',
    'menu',
    FALSE
),
(
    'menu.delete',
    'Delete Menu',
    'Menghapus kategori, produk, varian, dan add-on.',
    'menu',
    FALSE
)
ON CONFLICT (code)
DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    module = EXCLUDED.module,
    is_owner_only = EXCLUDED.is_owner_only;


-- =====================================================
-- 2. MENU CATEGORIES
-- =====================================================

CREATE TABLE public.menu_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_categories_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT unique_menu_category_per_restaurant
        UNIQUE (restaurant_id, name),

    CONSTRAINT unique_menu_category_id_restaurant
        UNIQUE (id, restaurant_id)
);


-- =====================================================
-- 3. MENU ITEMS
-- =====================================================

CREATE TABLE public.menu_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    category_id UUID,

    name TEXT NOT NULL,
    description TEXT,

    sku TEXT,
    image_url TEXT,

    base_price NUMERIC(12,2) NOT NULL DEFAULT 0,

    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_items_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT menu_items_price_non_negative
        CHECK (base_price >= 0),

    CONSTRAINT unique_menu_item_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT menu_items_category_restaurant_fk
        FOREIGN KEY (category_id, restaurant_id)
        REFERENCES public.menu_categories(id, restaurant_id)
        ON DELETE RESTRICT
);


CREATE UNIQUE INDEX unique_menu_item_sku_per_restaurant
ON public.menu_items (restaurant_id, sku)
WHERE sku IS NOT NULL;


-- =====================================================
-- 4. MENU VARIANTS
-- =====================================================

CREATE TABLE public.menu_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    menu_item_id UUID NOT NULL,

    name TEXT NOT NULL,

    price NUMERIC(12,2) NOT NULL,

    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_variants_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT menu_variants_price_non_negative
        CHECK (price >= 0),

    CONSTRAINT menu_variants_item_restaurant_fk
        FOREIGN KEY (menu_item_id, restaurant_id)
        REFERENCES public.menu_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT unique_menu_variant_per_item
        UNIQUE (restaurant_id, menu_item_id, name)
);


CREATE UNIQUE INDEX unique_default_variant_per_menu_item
ON public.menu_variants (menu_item_id)
WHERE is_default = TRUE AND is_active = TRUE;


-- =====================================================
-- 5. MENU ADDON GROUPS
-- =====================================================

CREATE TABLE public.menu_addon_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    min_selections INTEGER NOT NULL DEFAULT 0,
    max_selections INTEGER NOT NULL DEFAULT 1,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_addon_groups_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT menu_addon_groups_min_valid
        CHECK (min_selections >= 0),

    CONSTRAINT menu_addon_groups_max_valid
        CHECK (
            max_selections IS NULL
            OR max_selections >= min_selections
        ),

    CONSTRAINT unique_menu_addon_group_per_restaurant
        UNIQUE (restaurant_id, name),

    CONSTRAINT unique_menu_addon_group_id_restaurant
        UNIQUE (id, restaurant_id)
);


-- =====================================================
-- 6. MENU ADDONS
-- =====================================================

CREATE TABLE public.menu_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    addon_group_id UUID NOT NULL,

    name TEXT NOT NULL,
    description TEXT,

    price_delta NUMERIC(12,2) NOT NULL DEFAULT 0,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_addons_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT menu_addons_price_non_negative
        CHECK (price_delta >= 0),

    CONSTRAINT menu_addons_group_restaurant_fk
        FOREIGN KEY (addon_group_id, restaurant_id)
        REFERENCES public.menu_addon_groups(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT unique_menu_addon_per_group
        UNIQUE (restaurant_id, addon_group_id, name)
);


-- =====================================================
-- 7. MENU ITEM ADDON GROUP RELATION
-- =====================================================

CREATE TABLE public.menu_item_addon_groups (
    restaurant_id UUID NOT NULL,

    menu_item_id UUID NOT NULL,
    addon_group_id UUID NOT NULL,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (menu_item_id, addon_group_id),

    CONSTRAINT menu_item_addon_item_fk
        FOREIGN KEY (menu_item_id, restaurant_id)
        REFERENCES public.menu_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT menu_item_addon_group_fk
        FOREIGN KEY (addon_group_id, restaurant_id)
        REFERENCES public.menu_addon_groups(id, restaurant_id)
        ON DELETE RESTRICT
);


-- =====================================================
-- 8. UPDATED_AT FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION private.set_menu_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


CREATE TRIGGER set_menu_categories_updated_at
BEFORE UPDATE ON public.menu_categories
FOR EACH ROW
EXECUTE FUNCTION private.set_menu_updated_at();


CREATE TRIGGER set_menu_items_updated_at
BEFORE UPDATE ON public.menu_items
FOR EACH ROW
EXECUTE FUNCTION private.set_menu_updated_at();


CREATE TRIGGER set_menu_variants_updated_at
BEFORE UPDATE ON public.menu_variants
FOR EACH ROW
EXECUTE FUNCTION private.set_menu_updated_at();


CREATE TRIGGER set_menu_addon_groups_updated_at
BEFORE UPDATE ON public.menu_addon_groups
FOR EACH ROW
EXECUTE FUNCTION private.set_menu_updated_at();


CREATE TRIGGER set_menu_addons_updated_at
BEFORE UPDATE ON public.menu_addons
FOR EACH ROW
EXECUTE FUNCTION private.set_menu_updated_at();


-- =====================================================
-- 9. RESTAURANT PERMISSION CHECK
-- =====================================================

CREATE OR REPLACE FUNCTION private.has_restaurant_permission(
    p_restaurant_id UUID,
    p_permission_code TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_membership_id UUID;
    v_role_id UUID;
    v_permission_id UUID;
    v_is_allowed BOOLEAN;
BEGIN

    IF (SELECT auth.uid()) IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Owner has full control over owned restaurants.
    IF EXISTS (
        SELECT 1
        FROM public.restaurants r
        WHERE r.id = p_restaurant_id
          AND r.owner_id = (SELECT auth.uid())
    ) THEN
        RETURN TRUE;
    END IF;

    -- Find the employee's active assignment.
    SELECT rm.id, rm.role_id
    INTO v_membership_id, v_role_id
    FROM public.restaurant_members rm
    INNER JOIN public.restaurants r
        ON r.id = rm.restaurant_id
    INNER JOIN public.roles ro
        ON ro.id = rm.role_id
       AND ro.restaurant_id = rm.restaurant_id
    WHERE rm.restaurant_id = p_restaurant_id
      AND rm.user_id = (SELECT auth.uid())
      AND rm.assignment_status = 'active'
      AND rm.access_status = 'enabled'
      AND ro.is_active = TRUE
      AND r.is_active = TRUE
    LIMIT 1;

    IF v_membership_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Find requested permission.
    SELECT p.id
    INTO v_permission_id
    FROM public.permissions p
    WHERE p.code = p_permission_code
      AND p.is_owner_only = FALSE;

    IF v_permission_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Individual override takes priority over role permission.
    SELECT mpo.is_allowed
    INTO v_is_allowed
    FROM public.member_permission_overrides mpo
    WHERE mpo.membership_id = v_membership_id
      AND mpo.permission_id = v_permission_id;

    IF FOUND THEN
        RETURN v_is_allowed;
    END IF;

    -- Otherwise, use the employee's assigned role.
    RETURN EXISTS (
        SELECT 1
        FROM public.role_permissions rp
        WHERE rp.role_id = v_role_id
          AND rp.permission_id = v_permission_id
    );

END;
$$;


REVOKE ALL ON FUNCTION
    private.has_restaurant_permission(UUID, TEXT)
FROM PUBLIC;

GRANT USAGE ON SCHEMA private TO authenticated;

GRANT EXECUTE ON FUNCTION
    private.has_restaurant_permission(UUID, TEXT)
TO authenticated;


-- =====================================================
-- 10. INDEXES
-- =====================================================

CREATE INDEX idx_menu_categories_restaurant
ON public.menu_categories (restaurant_id);

CREATE INDEX idx_menu_items_restaurant
ON public.menu_items (restaurant_id);

CREATE INDEX idx_menu_items_category
ON public.menu_items (category_id);

CREATE INDEX idx_menu_variants_item
ON public.menu_variants (menu_item_id, restaurant_id);

CREATE INDEX idx_menu_addon_groups_restaurant
ON public.menu_addon_groups (restaurant_id);

CREATE INDEX idx_menu_addons_group
ON public.menu_addons (addon_group_id, restaurant_id);

CREATE INDEX idx_menu_item_addon_groups_item
ON public.menu_item_addon_groups (menu_item_id);

CREATE INDEX idx_menu_item_addon_groups_group
ON public.menu_item_addon_groups (addon_group_id);


-- =====================================================
-- 11. ENABLE ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.menu_categories
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_items
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_variants
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_addon_groups
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_addons
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_item_addon_groups
ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 12. TABLE PRIVILEGES
-- =====================================================

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE
    public.menu_categories,
    public.menu_items,
    public.menu_variants,
    public.menu_addon_groups,
    public.menu_addons,
    public.menu_item_addon_groups
TO authenticated;


-- =====================================================
-- 13. MENU CATEGORIES POLICIES
-- =====================================================

CREATE POLICY "Menu categories can be viewed with permission"
ON public.menu_categories
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu categories can be created with permission"
ON public.menu_categories
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
);

CREATE POLICY "Menu categories can be updated with permission"
ON public.menu_categories
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
)
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu categories can be deleted with permission"
ON public.menu_categories
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- 14. MENU ITEMS POLICIES
-- =====================================================

CREATE POLICY "Menu items can be viewed with permission"
ON public.menu_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu items can be created with permission"
ON public.menu_items
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
);

CREATE POLICY "Menu items can be updated with permission"
ON public.menu_items
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
)
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu items can be deleted with permission"
ON public.menu_items
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- 15. MENU VARIANTS POLICIES
-- =====================================================

CREATE POLICY "Menu variants can be viewed with permission"
ON public.menu_variants
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu variants can be created with permission"
ON public.menu_variants
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
);

CREATE POLICY "Menu variants can be updated with permission"
ON public.menu_variants
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
)
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu variants can be deleted with permission"
ON public.menu_variants
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- 16. MENU ADDON GROUPS POLICIES
-- =====================================================

CREATE POLICY "Menu addon groups can be viewed with permission"
ON public.menu_addon_groups
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu addon groups can be created with permission"
ON public.menu_addon_groups
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
);

CREATE POLICY "Menu addon groups can be updated with permission"
ON public.menu_addon_groups
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
)
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu addon groups can be deleted with permission"
ON public.menu_addon_groups
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- 17. MENU ADDONS POLICIES
-- =====================================================

CREATE POLICY "Menu addons can be viewed with permission"
ON public.menu_addons
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu addons can be created with permission"
ON public.menu_addons
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
);

CREATE POLICY "Menu addons can be updated with permission"
ON public.menu_addons
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
)
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu addons can be deleted with permission"
ON public.menu_addons
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- 18. MENU ITEM ADDON GROUP RELATION POLICIES
-- =====================================================

CREATE POLICY "Menu item addon groups can be viewed with permission"
ON public.menu_item_addon_groups
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.view')
);

CREATE POLICY "Menu item addon groups can be created with permission"
ON public.menu_item_addon_groups
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(restaurant_id, 'menu.create')
    OR
    private.has_restaurant_permission(restaurant_id, 'menu.update')
);

CREATE POLICY "Menu item addon groups can be deleted with permission"
ON public.menu_item_addon_groups
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(restaurant_id, 'menu.update')
    OR
    private.has_restaurant_permission(restaurant_id, 'menu.delete')
);


-- =====================================================
-- END OF MIGRATION
-- =====================================================
