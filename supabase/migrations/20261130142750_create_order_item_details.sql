
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 11
-- ORDER ITEM DETAILS
-- =========================================


-- =========================================
-- 0. ORDER ITEMS COMPOSITE UNIQUE
-- =========================================

ALTER TABLE public.order_items
ADD CONSTRAINT order_items_unique_id_restaurant
UNIQUE (id, restaurant_id);


-- =========================================
-- 1. ORDER ITEM VARIANTS
-- =========================================

CREATE TABLE public.order_item_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    order_item_id UUID NOT NULL,

    menu_variant_id UUID,

    variant_name TEXT NOT NULL,

    quantity NUMERIC(12,3) NOT NULL DEFAULT 1,

    unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,

    total_price NUMERIC(14,2)
        GENERATED ALWAYS AS (quantity * unit_price) STORED,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_item_variants_item_fk
        FOREIGN KEY (order_item_id, restaurant_id)
        REFERENCES public.order_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT order_item_variants_source_fk
        FOREIGN KEY (menu_variant_id, restaurant_id)
        REFERENCES public.menu_variants(id, restaurant_id)
        ON DELETE SET NULL (menu_variant_id),

    CONSTRAINT order_item_variants_quantity_positive
        CHECK (quantity > 0),

    CONSTRAINT order_item_variants_price_nonnegative
        CHECK (unit_price >= 0)
);


-- =========================================
-- 2. ORDER ITEM ADDONS
-- =========================================

CREATE TABLE public.order_item_addons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    order_item_id UUID NOT NULL,

    menu_addon_id UUID,

    addon_name TEXT NOT NULL,

    quantity NUMERIC(12,3) NOT NULL DEFAULT 1,

    unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,

    total_price NUMERIC(14,2)
        GENERATED ALWAYS AS (quantity * unit_price) STORED,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_item_addons_item_fk
        FOREIGN KEY (order_item_id, restaurant_id)
        REFERENCES public.order_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT order_item_addons_source_fk
        FOREIGN KEY (menu_addon_id, restaurant_id)
        REFERENCES public.menu_addons(id, restaurant_id)
        ON DELETE SET NULL (menu_addon_id),

    CONSTRAINT order_item_addons_quantity_positive
        CHECK (quantity > 0),

    CONSTRAINT order_item_addons_price_nonnegative
        CHECK (unit_price >= 0)
);


-- =========================================
-- 3. ORDER ITEM PACKAGING
-- =========================================

CREATE TABLE public.order_item_packaging (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    order_item_id UUID NOT NULL,

    inventory_item_id UUID,

    packaging_name TEXT NOT NULL,

    service_type public.menu_service_type NOT NULL,

    quantity NUMERIC(12,3) NOT NULL DEFAULT 1,

    unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0,

    is_optional BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_item_packaging_item_fk
        FOREIGN KEY (order_item_id, restaurant_id)
        REFERENCES public.order_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT order_item_packaging_inventory_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE SET NULL (inventory_item_id),

    CONSTRAINT order_item_packaging_quantity_positive
        CHECK (quantity > 0),

    CONSTRAINT order_item_packaging_cost_nonnegative
        CHECK (unit_cost >= 0)
);


-- =========================================
-- 4. ORDER ITEM RECIPE SNAPSHOTS
-- =========================================

CREATE TABLE public.order_item_recipe_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    order_item_id UUID NOT NULL,

    inventory_item_id UUID,

    inventory_item_name TEXT NOT NULL,

    quantity_per_order NUMERIC(14,4) NOT NULL,

    unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0,

    total_cost NUMERIC(14,4)
        GENERATED ALWAYS AS (
            quantity_per_order * unit_cost
        ) STORED,

    source_type TEXT NOT NULL,

    source_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_item_recipe_components_item_fk
        FOREIGN KEY (order_item_id, restaurant_id)
        REFERENCES public.order_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT order_item_recipe_components_inventory_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE SET NULL (inventory_item_id),

    CONSTRAINT order_item_recipe_components_quantity_positive
        CHECK (quantity_per_order > 0),

    CONSTRAINT order_item_recipe_components_cost_nonnegative
        CHECK (unit_cost >= 0),

    CONSTRAINT order_item_recipe_components_source_type_valid
        CHECK (
            source_type IN (
                'base_recipe',
                'variant',
                'addon',
                'packaging'
            )
        )
);


-- =========================================
-- 5. INDEXES
-- =========================================

CREATE INDEX idx_order_item_variants_item
    ON public.order_item_variants(order_item_id);

CREATE INDEX idx_order_item_addons_item
    ON public.order_item_addons(order_item_id);

CREATE INDEX idx_order_item_packaging_item
    ON public.order_item_packaging(order_item_id);

CREATE INDEX idx_order_item_packaging_inventory
    ON public.order_item_packaging(inventory_item_id);

CREATE INDEX idx_order_item_recipe_components_item
    ON public.order_item_recipe_components(order_item_id);

CREATE INDEX idx_order_item_recipe_components_inventory
    ON public.order_item_recipe_components(inventory_item_id);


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
    'order.detail.view',
    'order',
    'View Order Details',
    'Melihat detail varian, add-on, packaging, dan resep pesanan',
    FALSE
),
(
    'order.detail.create',
    'order',
    'Create Order Details',
    'Menyimpan detail varian, add-on, packaging, dan resep pesanan',
    FALSE
),
(
    'order.detail.update',
    'order',
    'Update Order Details',
    'Mengubah detail pesanan yang masih dapat diedit',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 7. ENABLE RLS
-- =========================================

ALTER TABLE public.order_item_variants
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_item_addons
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_item_packaging
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_item_recipe_components
ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 8. RLS POLICIES
-- =========================================

-- VARIANTS

CREATE POLICY "Users can view order item variants"
ON public.order_item_variants
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.view'
    )
);

CREATE POLICY "Users can create order item variants"
ON public.order_item_variants
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.create'
    )
);

CREATE POLICY "Users can update order item variants"
ON public.order_item_variants
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
);


-- ADDONS

CREATE POLICY "Users can view order item addons"
ON public.order_item_addons
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.view'
    )
);

CREATE POLICY "Users can create order item addons"
ON public.order_item_addons
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.create'
    )
);

CREATE POLICY "Users can update order item addons"
ON public.order_item_addons
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
);


-- PACKAGING

CREATE POLICY "Users can view order item packaging"
ON public.order_item_packaging
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.view'
    )
);

CREATE POLICY "Users can create order item packaging"
ON public.order_item_packaging
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.create'
    )
);

CREATE POLICY "Users can update order item packaging"
ON public.order_item_packaging
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
);


-- RECIPE COMPONENTS

CREATE POLICY "Users can view order item recipe components"
ON public.order_item_recipe_components
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.view'
    )
);

CREATE POLICY "Users can create order item recipe components"
ON public.order_item_recipe_components
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.create'
    )
);

CREATE POLICY "Users can update order item recipe components"
ON public.order_item_recipe_components
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.detail.update'
    )
);
