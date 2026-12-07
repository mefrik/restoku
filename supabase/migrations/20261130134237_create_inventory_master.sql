
-- =====================================================
-- RESTOKU
-- MIGRATION: INVENTORY MASTER
-- =====================================================

-- =====================================================
-- 1. ENUM TYPES
-- =====================================================

DO $$
BEGIN
    CREATE TYPE public.inventory_item_type AS ENUM (
        'raw_material',
        'packaging',
        'operational_supply',
        'equipment'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;


-- =====================================================
-- 2. GLOBAL INVENTORY UNITS
-- =====================================================

CREATE TABLE public.inventory_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    symbol TEXT NOT NULL,

    dimension TEXT NOT NULL
        CHECK (
            dimension IN (
                'mass',
                'volume',
                'count',
                'length',
                'other'
            )
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_units_code_not_empty
        CHECK (LENGTH(TRIM(code)) > 0),

    CONSTRAINT inventory_units_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0)
);


-- =====================================================
-- 3. SEED STANDARD UNITS
-- =====================================================

INSERT INTO public.inventory_units
    (code, name, symbol, dimension, sort_order)
VALUES
    ('mg', 'Milligram', 'mg', 'mass', 1),
    ('g', 'Gram', 'g', 'mass', 2),
    ('kg', 'Kilogram', 'kg', 'mass', 3),

    ('ml', 'Milliliter', 'ml', 'volume', 4),
    ('l', 'Liter', 'L', 'volume', 5),

    ('pcs', 'Pieces', 'pcs', 'count', 6),
    ('pack', 'Pack', 'pack', 'count', 7),
    ('box', 'Box', 'box', 'count', 8),
    ('bottle', 'Bottle', 'btl', 'count', 9),
    ('sachet', 'Sachet', 'sachet', 'count', 10),

    ('cm', 'Centimeter', 'cm', 'length', 11),
    ('m', 'Meter', 'm', 'length', 12)

ON CONFLICT (code) DO NOTHING;


-- =====================================================
-- 4. INVENTORY CATEGORIES
-- =====================================================

CREATE TABLE public.inventory_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    item_type public.inventory_item_type NOT NULL,

    name TEXT NOT NULL,
    description TEXT,

    sort_order INTEGER NOT NULL DEFAULT 0,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_categories_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT inventory_categories_unique_name
        UNIQUE (restaurant_id, item_type, name),

    CONSTRAINT inventory_categories_unique_reference
        UNIQUE (id, restaurant_id, item_type)
);


-- =====================================================
-- 5. INVENTORY ITEMS
-- =====================================================

CREATE TABLE public.inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    category_id UUID NOT NULL,

    item_type public.inventory_item_type NOT NULL,

    sku TEXT,
    barcode TEXT,

    name TEXT NOT NULL,
    description TEXT,

    brand TEXT,

    stock_unit_id UUID NOT NULL
        REFERENCES public.inventory_units(id),

    purchase_unit_id UUID
        REFERENCES public.inventory_units(id),

    minimum_stock NUMERIC(18,6) NOT NULL DEFAULT 0,

    reorder_quantity NUMERIC(18,6),

    is_stock_tracked BOOLEAN NOT NULL DEFAULT TRUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    notes TEXT,

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_items_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT inventory_items_minimum_stock_check
        CHECK (minimum_stock >= 0),

    CONSTRAINT inventory_items_reorder_quantity_check
        CHECK (
            reorder_quantity IS NULL
            OR reorder_quantity > 0
        ),

    CONSTRAINT inventory_items_category_reference
        FOREIGN KEY (
            category_id,
            restaurant_id,
            item_type
        )
        REFERENCES public.inventory_categories (
            id,
            restaurant_id,
            item_type
        )
        ON DELETE RESTRICT,

    CONSTRAINT inventory_items_unique_reference
        UNIQUE (id, restaurant_id)
);


-- =====================================================
-- 6. INVENTORY ITEM UNIT CONVERSIONS
-- =====================================================

CREATE TABLE public.inventory_item_unit_conversions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    unit_id UUID NOT NULL
        REFERENCES public.inventory_units(id),

    conversion_to_stock_unit NUMERIC(18,6) NOT NULL,

    is_purchase_unit BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_conversion_factor_positive
        CHECK (conversion_to_stock_unit > 0),

    CONSTRAINT inventory_conversion_unique_unit
        UNIQUE (inventory_item_id, unit_id),

    CONSTRAINT inventory_conversion_item_reference
        FOREIGN KEY (
            inventory_item_id,
            restaurant_id
        )
        REFERENCES public.inventory_items (
            id,
            restaurant_id
        )
        ON DELETE CASCADE
);


-- =====================================================
-- 7. INDEXES
-- =====================================================

CREATE INDEX idx_inventory_categories_restaurant
ON public.inventory_categories (restaurant_id);

CREATE INDEX idx_inventory_categories_type
ON public.inventory_categories (
    restaurant_id,
    item_type
);

CREATE INDEX idx_inventory_items_restaurant
ON public.inventory_items (restaurant_id);

CREATE INDEX idx_inventory_items_category
ON public.inventory_items (
    restaurant_id,
    category_id
);

CREATE INDEX idx_inventory_items_type
ON public.inventory_items (
    restaurant_id,
    item_type
);

CREATE INDEX idx_inventory_items_active
ON public.inventory_items (
    restaurant_id,
    is_active
);

CREATE UNIQUE INDEX idx_inventory_items_sku_unique
ON public.inventory_items (
    restaurant_id,
    LOWER(sku)
)
WHERE sku IS NOT NULL;

CREATE UNIQUE INDEX idx_inventory_items_barcode_unique
ON public.inventory_items (
    restaurant_id,
    barcode
)
WHERE barcode IS NOT NULL;

CREATE INDEX idx_inventory_conversions_item
ON public.inventory_item_unit_conversions (
    restaurant_id,
    inventory_item_id
);


-- =====================================================
-- 8. UPDATED_AT TRIGGER FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION private.set_inventory_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


-- =====================================================
-- 9. UPDATED_AT TRIGGERS
-- =====================================================

CREATE TRIGGER set_inventory_categories_updated_at
BEFORE UPDATE ON public.inventory_categories
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


CREATE TRIGGER set_inventory_items_updated_at
BEFORE UPDATE ON public.inventory_items
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


CREATE TRIGGER set_inventory_conversions_updated_at
BEFORE UPDATE ON public.inventory_item_unit_conversions
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =====================================================
-- 10. INVENTORY PERMISSIONS
-- =====================================================

INSERT INTO public.permissions (
    code,
    module,
    name,
    description,
    is_owner_only
)
VALUES
(
    'inventory.view',
    'inventory',
    'View Inventory',
    'View inventory categories, items, and unit conversions',
    FALSE
),
(
    'inventory.create',
    'inventory',
    'Create Inventory',
    'Create inventory categories and items',
    FALSE
),
(
    'inventory.update',
    'inventory',
    'Update Inventory',
    'Update inventory categories and items',
    FALSE
),
(
    'inventory.delete',
    'inventory',
    'Delete Inventory',
    'Delete inventory categories and items',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =====================================================
-- 11. ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.inventory_units
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_categories
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_items
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_item_unit_conversions
ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 12. UNIT POLICIES
-- =====================================================

CREATE POLICY "Authenticated users can view inventory units"
ON public.inventory_units
FOR SELECT
TO authenticated
USING (TRUE);


-- =====================================================
-- 13. CATEGORY POLICIES
-- =====================================================

CREATE POLICY "Inventory categories can be viewed with permission"
ON public.inventory_categories
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.view'
    )
);


CREATE POLICY "Inventory categories can be created with permission"
ON public.inventory_categories
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.create'
    )
);


CREATE POLICY "Inventory categories can be updated with permission"
ON public.inventory_categories
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
);


CREATE POLICY "Inventory categories can be deleted with permission"
ON public.inventory_categories
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.delete'
    )
);


-- =====================================================
-- 14. ITEM POLICIES
-- =====================================================

CREATE POLICY "Inventory items can be viewed with permission"
ON public.inventory_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.view'
    )
);


CREATE POLICY "Inventory items can be created with permission"
ON public.inventory_items
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.create'
    )
);


CREATE POLICY "Inventory items can be updated with permission"
ON public.inventory_items
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
);


CREATE POLICY "Inventory items can be deleted with permission"
ON public.inventory_items
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.delete'
    )
);


-- =====================================================
-- 15. UNIT CONVERSION POLICIES
-- =====================================================

CREATE POLICY "Inventory conversions can be viewed with permission"
ON public.inventory_item_unit_conversions
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.view'
    )
);


CREATE POLICY "Inventory conversions can be created with permission"
ON public.inventory_item_unit_conversions
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.create'
    )
    OR
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
);


CREATE POLICY "Inventory conversions can be updated with permission"
ON public.inventory_item_unit_conversions
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
);


CREATE POLICY "Inventory conversions can be deleted with permission"
ON public.inventory_item_unit_conversions
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.update'
    )
    OR
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.delete'
    )
);


-- =====================================================
-- END OF MIGRATION
-- =====================================================
