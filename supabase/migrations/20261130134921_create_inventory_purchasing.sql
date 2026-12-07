
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 04: INVENTORY PURCHASING
-- =========================================


-- =========================================
-- 1. PURCHASE STATUS
-- =========================================

DO $$
BEGIN
    CREATE TYPE public.inventory_purchase_status AS ENUM (
        'draft',
        'ordered',
        'partially_received',
        'received',
        'cancelled'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;


-- =========================================
-- 2. INVENTORY PURCHASES
-- =========================================

CREATE TABLE public.inventory_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    supplier_id UUID,

    purchase_number TEXT NOT NULL,

    status public.inventory_purchase_status
        NOT NULL DEFAULT 'draft',

    purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,

    expected_date DATE,

    received_at TIMESTAMPTZ,

    subtotal NUMERIC(18, 4) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18, 4) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(18, 4) NOT NULL DEFAULT 0,
    additional_cost NUMERIC(18, 4) NOT NULL DEFAULT 0,

    total_amount NUMERIC(18, 4)
        GENERATED ALWAYS AS (
            subtotal
            - discount_amount
            + tax_amount
            + additional_cost
        ) STORED,

    notes TEXT,

    created_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    ordered_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    received_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    cancelled_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    cancelled_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_purchases_supplier_restaurant_fk
        FOREIGN KEY (supplier_id, restaurant_id)
        REFERENCES public.inventory_suppliers(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchases_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT inventory_purchases_number_unique
        UNIQUE (restaurant_id, purchase_number),

    CONSTRAINT inventory_purchases_amount_nonnegative
        CHECK (
            subtotal >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
            AND additional_cost >= 0
        ),

    CONSTRAINT inventory_purchases_discount_limit
        CHECK (discount_amount <= subtotal),

    CONSTRAINT inventory_purchases_expected_date_check
        CHECK (
            expected_date IS NULL
            OR expected_date >= purchase_date
        ),

    CONSTRAINT inventory_purchases_received_check
        CHECK (
            (
                status = 'received'
                AND received_at IS NOT NULL
                AND received_by IS NOT NULL
            )
            OR
            (
                status <> 'received'
            )
        ),

    CONSTRAINT inventory_purchases_cancelled_check
        CHECK (
            (
                status = 'cancelled'
                AND cancelled_at IS NOT NULL
            )
            OR
            (
                status <> 'cancelled'
            )
        )
);

-- =========================================
-- 2A. STOCK MOVEMENT REFERENCE CONSTRAINT
-- =========================================

ALTER TABLE public.inventory_stock_movements
ADD CONSTRAINT inventory_stock_movements_unique_id_restaurant
UNIQUE (id, restaurant_id);


-- =========================================
-- 3. INVENTORY PURCHASE ITEMS
-- =========================================

CREATE TABLE public.inventory_purchase_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    purchase_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    unit_id UUID NOT NULL
        REFERENCES public.inventory_units(id)
        ON DELETE RESTRICT,

    quantity NUMERIC(18, 4) NOT NULL,

    conversion_to_stock_unit NUMERIC(18, 6)
        NOT NULL,

    received_quantity NUMERIC(18, 4)
        NOT NULL DEFAULT 0,

    unit_price NUMERIC(18, 4) NOT NULL,

    discount_amount NUMERIC(18, 4)
        NOT NULL DEFAULT 0,

    tax_amount NUMERIC(18, 4)
        NOT NULL DEFAULT 0,

    line_total NUMERIC(18, 4)
        GENERATED ALWAYS AS (
            (quantity * unit_price)
            - discount_amount
            + tax_amount
        ) STORED,

    stock_quantity NUMERIC(18, 4)
        GENERATED ALWAYS AS (
            quantity * conversion_to_stock_unit
        ) STORED,

    movement_id UUID,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_purchase_items_purchase_restaurant_fk
        FOREIGN KEY (purchase_id, restaurant_id)
        REFERENCES public.inventory_purchases(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT inventory_purchase_items_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_items_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT inventory_purchase_items_movement_restaurant_fk
        FOREIGN KEY (movement_id, restaurant_id)
        REFERENCES public.inventory_stock_movements(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_items_quantity_check
        CHECK (
            quantity > 0
            AND conversion_to_stock_unit > 0
            AND received_quantity >= 0
            AND received_quantity <= quantity
        ),

    CONSTRAINT inventory_purchase_items_price_check
        CHECK (
            unit_price >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
            AND discount_amount <= quantity * unit_price
        )
);


-- =========================================
-- 4. INDEXES
-- =========================================

CREATE INDEX idx_inventory_purchases_restaurant
    ON public.inventory_purchases(restaurant_id);

CREATE INDEX idx_inventory_purchases_supplier
    ON public.inventory_purchases(restaurant_id, supplier_id);

CREATE INDEX idx_inventory_purchases_status
    ON public.inventory_purchases(restaurant_id, status);

CREATE INDEX idx_inventory_purchases_date
    ON public.inventory_purchases(restaurant_id, purchase_date DESC);

CREATE INDEX idx_inventory_purchase_items_purchase
    ON public.inventory_purchase_items(purchase_id);

CREATE INDEX idx_inventory_purchase_items_item
    ON public.inventory_purchase_items(
        restaurant_id,
        inventory_item_id
    );


-- =========================================
-- 5. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_inventory_purchases_updated_at
BEFORE UPDATE ON public.inventory_purchases
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_inventory_purchase_items_updated_at
BEFORE UPDATE ON public.inventory_purchase_items
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 6. INVENTORY PURCHASING PERMISSIONS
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
    'inventory.purchase.view',
    'inventory',
    'View Inventory Purchases',
    'View purchase transactions',
    FALSE
),
(
    'inventory.purchase.create',
    'inventory',
    'Create Inventory Purchases',
    'Create purchase transactions',
    FALSE
),
(
    'inventory.purchase.update',
    'inventory',
    'Update Inventory Purchases',
    'Update draft purchase transactions',
    FALSE
),
(
    'inventory.purchase.order',
    'inventory',
    'Order Inventory Purchases',
    'Confirm and order purchases',
    FALSE
),
(
    'inventory.purchase.receive',
    'inventory',
    'Receive Inventory Purchases',
    'Receive purchased inventory',
    FALSE
),
(
    'inventory.purchase.cancel',
    'inventory',
    'Cancel Inventory Purchases',
    'Cancel purchase transactions',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 7. ENABLE ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.inventory_purchases
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_purchase_items
    ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 8. PURCHASE POLICIES
-- =========================================

CREATE POLICY "inventory_purchases_select"
ON public.inventory_purchases
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.view'
    )
);

CREATE POLICY "inventory_purchases_insert"
ON public.inventory_purchases
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.create'
    )
);

CREATE POLICY "inventory_purchases_update"
ON public.inventory_purchases
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.update'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.order'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.receive'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.cancel'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.update'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.order'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.receive'
    )
    OR private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.cancel'
    )
);


-- =========================================
-- 9. PURCHASE ITEM POLICIES
-- =========================================

CREATE POLICY "inventory_purchase_items_select"
ON public.inventory_purchase_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.view'
    )
);

CREATE POLICY "inventory_purchase_items_insert"
ON public.inventory_purchase_items
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.create'
    )
);

CREATE POLICY "inventory_purchase_items_update"
ON public.inventory_purchase_items
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.update'
    )
);

CREATE POLICY "inventory_purchase_items_delete"
ON public.inventory_purchase_items
FOR DELETE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.update'
    )
);


-- =========================================
-- END MIGRATION 04
-- =========================================
