
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 05: MENU RECIPE MANAGEMENT
-- =========================================


-- =========================================
-- 0. MENU REFERENCE CONSTRAINTS
-- =========================================

ALTER TABLE public.menu_variants
ADD CONSTRAINT menu_variants_unique_id_restaurant
UNIQUE (id, restaurant_id);

ALTER TABLE public.menu_addons
ADD CONSTRAINT menu_addons_unique_id_restaurant
UNIQUE (id, restaurant_id);



-- =========================================
-- 1. MENU ITEM RECIPES
-- =========================================

CREATE TABLE public.menu_item_recipes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    menu_item_id UUID NOT NULL,

    name TEXT NOT NULL DEFAULT 'Default Recipe',

    description TEXT,

    is_default BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_item_recipes_menu_item_restaurant_fk
        FOREIGN KEY (menu_item_id, restaurant_id)
        REFERENCES public.menu_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT menu_item_recipes_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT menu_item_recipes_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0)
);


-- =========================================
-- 2. MENU RECIPE COMPONENTS
-- =========================================

CREATE TABLE public.menu_recipe_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    recipe_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    quantity NUMERIC(18, 4) NOT NULL,

    notes TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_recipe_components_recipe_restaurant_fk
        FOREIGN KEY (recipe_id, restaurant_id)
        REFERENCES public.menu_item_recipes(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT menu_recipe_components_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT menu_recipe_components_unique_item
        UNIQUE (recipe_id, inventory_item_id),

    CONSTRAINT menu_recipe_components_quantity_check
        CHECK (quantity > 0)
);


-- =========================================
-- 3. MENU VARIANT RECIPE COMPONENTS
-- =========================================

CREATE TABLE public.menu_variant_recipe_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    menu_variant_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    quantity_change NUMERIC(18, 4) NOT NULL,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_variant_recipe_components_variant_restaurant_fk
        FOREIGN KEY (menu_variant_id, restaurant_id)
        REFERENCES public.menu_variants(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT menu_variant_recipe_components_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT menu_variant_recipe_components_unique_item
        UNIQUE (menu_variant_id, inventory_item_id),

    CONSTRAINT menu_variant_recipe_components_quantity_check
        CHECK (quantity_change <> 0)
);


-- =========================================
-- 4. MENU ADDON RECIPE COMPONENTS
-- =========================================

CREATE TABLE public.menu_addon_recipe_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    menu_addon_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    quantity NUMERIC(18, 4) NOT NULL,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_addon_recipe_components_addon_restaurant_fk
        FOREIGN KEY (menu_addon_id, restaurant_id)
        REFERENCES public.menu_addons(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT menu_addon_recipe_components_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT menu_addon_recipe_components_unique_item
        UNIQUE (menu_addon_id, inventory_item_id),

    CONSTRAINT menu_addon_recipe_components_quantity_check
        CHECK (quantity > 0)
);


-- =========================================
-- 5. INDEXES
-- =========================================

CREATE INDEX idx_menu_item_recipes_restaurant
    ON public.menu_item_recipes(restaurant_id);

CREATE INDEX idx_menu_item_recipes_menu_item
    ON public.menu_item_recipes(menu_item_id);

CREATE UNIQUE INDEX idx_menu_item_recipes_default
    ON public.menu_item_recipes(menu_item_id)
    WHERE is_default = TRUE;

CREATE INDEX idx_menu_recipe_components_recipe
    ON public.menu_recipe_components(recipe_id);

CREATE INDEX idx_menu_recipe_components_item
    ON public.menu_recipe_components(
        restaurant_id,
        inventory_item_id
    );

CREATE INDEX idx_menu_variant_recipe_components_variant
    ON public.menu_variant_recipe_components(menu_variant_id);

CREATE INDEX idx_menu_variant_recipe_components_item
    ON public.menu_variant_recipe_components(
        restaurant_id,
        inventory_item_id
    );

CREATE INDEX idx_menu_addon_recipe_components_addon
    ON public.menu_addon_recipe_components(menu_addon_id);

CREATE INDEX idx_menu_addon_recipe_components_item
    ON public.menu_addon_recipe_components(
        restaurant_id,
        inventory_item_id
    );


-- =========================================
-- 6. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_menu_item_recipes_updated_at
BEFORE UPDATE ON public.menu_item_recipes
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_menu_recipe_components_updated_at
BEFORE UPDATE ON public.menu_recipe_components
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_menu_variant_recipe_components_updated_at
BEFORE UPDATE ON public.menu_variant_recipe_components
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_menu_addon_recipe_components_updated_at
BEFORE UPDATE ON public.menu_addon_recipe_components
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 7. RECIPE PERMISSIONS
-- =========================================

INSERT INTO public.permissions (
    code,
    module,
    name,
    description,
    is_owner_only
)
VALUES
(
    'menu.recipe.view',
    'menu',
    'View Menu Recipes',
    'View recipes and ingredient compositions',
    FALSE
),
(
    'menu.recipe.create',
    'menu',
    'Create Menu Recipes',
    'Create recipes and recipe components',
    FALSE
),
(
    'menu.recipe.update',
    'menu',
    'Update Menu Recipes',
    'Update recipes and recipe components',
    FALSE
),
(
    'menu.recipe.delete',
    'menu',
    'Delete Menu Recipes',
    'Delete recipes and recipe components',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 8. ENABLE ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.menu_item_recipes
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_recipe_components
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_variant_recipe_components
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.menu_addon_recipe_components
    ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 9. MENU ITEM RECIPES POLICIES
-- =========================================

CREATE POLICY "menu_item_recipes_select"
ON public.menu_item_recipes
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.view'
    )
);

CREATE POLICY "menu_item_recipes_insert"
ON public.menu_item_recipes
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.create'
    )
);

CREATE POLICY "menu_item_recipes_update"
ON public.menu_item_recipes
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
);

CREATE POLICY "menu_item_recipes_delete"
ON public.menu_item_recipes
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.delete'
    )
);


-- =========================================
-- 10. MENU RECIPE COMPONENTS POLICIES
-- =========================================

CREATE POLICY "menu_recipe_components_select"
ON public.menu_recipe_components
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.view'
    )
);

CREATE POLICY "menu_recipe_components_insert"
ON public.menu_recipe_components
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.create'
    )
);

CREATE POLICY "menu_recipe_components_update"
ON public.menu_recipe_components
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
);

CREATE POLICY "menu_recipe_components_delete"
ON public.menu_recipe_components
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.delete'
    )
);


-- =========================================
-- 11. VARIANT RECIPE COMPONENTS POLICIES
-- =========================================

CREATE POLICY "menu_variant_recipe_components_select"
ON public.menu_variant_recipe_components
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.view'
    )
);

CREATE POLICY "menu_variant_recipe_components_insert"
ON public.menu_variant_recipe_components
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.create'
    )
);

CREATE POLICY "menu_variant_recipe_components_update"
ON public.menu_variant_recipe_components
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
);

CREATE POLICY "menu_variant_recipe_components_delete"
ON public.menu_variant_recipe_components
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.delete'
    )
);


-- =========================================
-- 12. ADDON RECIPE COMPONENTS POLICIES
-- =========================================

CREATE POLICY "menu_addon_recipe_components_select"
ON public.menu_addon_recipe_components
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.view'
    )
);

CREATE POLICY "menu_addon_recipe_components_insert"
ON public.menu_addon_recipe_components
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.create'
    )
);

CREATE POLICY "menu_addon_recipe_components_update"
ON public.menu_addon_recipe_components
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.update'
    )
);

CREATE POLICY "menu_addon_recipe_components_delete"
ON public.menu_addon_recipe_components
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.recipe.delete'
    )
);


-- =========================================
-- END MIGRATION 05
-- =========================================
