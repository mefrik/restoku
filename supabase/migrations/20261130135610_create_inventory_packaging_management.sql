
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 06
-- PACKAGING MANAGEMENT
-- =========================================


-- =========================================
-- 1. PACKAGING SERVICE TYPE
-- =========================================

CREATE TYPE public.menu_service_type AS ENUM (
    'dine_in',
    'takeaway',
    'dine_in_packaged'
);


-- =========================================
-- 2. INVENTORY ITEM REFERENCE CONSTRAINT
-- =========================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.inventory_items'::regclass
          AND conname = 'inventory_items_unique_id_restaurant'
    ) THEN
        ALTER TABLE public.inventory_items
        ADD CONSTRAINT inventory_items_unique_id_restaurant
        UNIQUE (id, restaurant_id);
    END IF;
END;
$$;


-- =========================================
-- 3. MENU PACKAGING COMPONENTS
-- =========================================

CREATE TABLE public.menu_item_packaging_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    menu_item_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    service_type public.menu_service_type NOT NULL,

    quantity NUMERIC(14,4) NOT NULL DEFAULT 1
        CHECK (quantity > 0),

    is_default BOOLEAN NOT NULL DEFAULT TRUE,

    is_optional BOOLEAN NOT NULL DEFAULT FALSE,

    notes TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT menu_packaging_default_optional_check
        CHECK (NOT (is_default AND is_optional)),

    CONSTRAINT menu_packaging_unique_item_service
        UNIQUE (
            restaurant_id,
            menu_item_id,
            inventory_item_id,
            service_type
        ),

    CONSTRAINT menu_packaging_menu_item_fk
        FOREIGN KEY (menu_item_id, restaurant_id)
        REFERENCES public.menu_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT menu_packaging_inventory_item_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT
);


-- =========================================
-- 4. INDEXES
-- =========================================

CREATE INDEX idx_menu_packaging_restaurant
ON public.menu_item_packaging_components(restaurant_id);

CREATE INDEX idx_menu_packaging_menu_item
ON public.menu_item_packaging_components(menu_item_id);

CREATE INDEX idx_menu_packaging_inventory_item
ON public.menu_item_packaging_components(inventory_item_id);

CREATE INDEX idx_menu_packaging_service_type
ON public.menu_item_packaging_components(service_type);


-- =========================================
-- 5. UPDATED AT TRIGGER
-- =========================================

CREATE TRIGGER set_menu_packaging_updated_at
BEFORE UPDATE ON public.menu_item_packaging_components
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 6. PERMISSIONS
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
    'menu.packaging.view',
    'menu',
    'View Menu Packaging',
    'Melihat pengaturan kemasan menu',
    FALSE
),
(
    'menu.packaging.create',
    'menu',
    'Create Menu Packaging',
    'Menambahkan pengaturan kemasan menu',
    FALSE
),
(
    'menu.packaging.update',
    'menu',
    'Update Menu Packaging',
    'Mengubah pengaturan kemasan menu',
    FALSE
),
(
    'menu.packaging.delete',
    'menu',
    'Delete Menu Packaging',
    'Menghapus pengaturan kemasan menu',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 7. ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.menu_item_packaging_components
ENABLE ROW LEVEL SECURITY;


-- SELECT

CREATE POLICY menu_packaging_select
ON public.menu_item_packaging_components
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.packaging.view'
    )
);


-- INSERT

CREATE POLICY menu_packaging_insert
ON public.menu_item_packaging_components
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.packaging.create'
    )
);


-- UPDATE

CREATE POLICY menu_packaging_update
ON public.menu_item_packaging_components
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.packaging.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.packaging.update'
    )
);


-- DELETE

CREATE POLICY menu_packaging_delete
ON public.menu_item_packaging_components
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'menu.packaging.delete'
    )
);
