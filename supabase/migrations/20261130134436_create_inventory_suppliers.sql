
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 02: INVENTORY SUPPLIERS
-- =========================================


-- =========================================
-- 1. INVENTORY SUPPLIERS
-- =========================================

CREATE TABLE public.inventory_suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    code TEXT,
    name TEXT NOT NULL,

    contact_person TEXT,
    phone TEXT,
    email TEXT,

    address TEXT,
    city TEXT,
    province TEXT,
    postal_code TEXT,
    country TEXT DEFAULT 'Indonesia',

    notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_suppliers_name_not_empty
        CHECK (LENGTH(TRIM(name)) > 0),

    CONSTRAINT inventory_suppliers_unique_id_restaurant
        UNIQUE (id, restaurant_id)
);


-- =========================================
-- 2. INDEXES
-- =========================================

CREATE INDEX idx_inventory_suppliers_restaurant
    ON public.inventory_suppliers(restaurant_id);

CREATE INDEX idx_inventory_suppliers_name
    ON public.inventory_suppliers(restaurant_id, name);

CREATE INDEX idx_inventory_suppliers_active
    ON public.inventory_suppliers(restaurant_id, is_active);


CREATE UNIQUE INDEX idx_inventory_suppliers_code_unique
    ON public.inventory_suppliers(restaurant_id, LOWER(code))
    WHERE code IS NOT NULL AND TRIM(code) <> '';


-- =========================================
-- 3. UPDATED AT TRIGGER
-- =========================================

CREATE TRIGGER set_inventory_suppliers_updated_at
BEFORE UPDATE ON public.inventory_suppliers
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 4. INVENTORY SUPPLIER PERMISSIONS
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
    'inventory.supplier.view',
    'inventory',
    'View Inventory Suppliers',
    'View supplier information',
    FALSE
),
(
    'inventory.supplier.create',
    'inventory',
    'Create Inventory Suppliers',
    'Create new suppliers',
    FALSE
),
(
    'inventory.supplier.update',
    'inventory',
    'Update Inventory Suppliers',
    'Update supplier information',
    FALSE
),
(
    'inventory.supplier.delete',
    'inventory',
    'Delete Inventory Suppliers',
    'Delete suppliers',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 5. ENABLE ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.inventory_suppliers
ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 6. RLS POLICIES
-- =========================================

CREATE POLICY "inventory_suppliers_select"
ON public.inventory_suppliers
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.supplier.view'
    )
);


CREATE POLICY "inventory_suppliers_insert"
ON public.inventory_suppliers
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.supplier.create'
    )
);


CREATE POLICY "inventory_suppliers_update"
ON public.inventory_suppliers
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.supplier.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.supplier.update'
    )
);


CREATE POLICY "inventory_suppliers_delete"
ON public.inventory_suppliers
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.supplier.delete'
    )
);


-- =========================================
-- END MIGRATION 02
-- =========================================
