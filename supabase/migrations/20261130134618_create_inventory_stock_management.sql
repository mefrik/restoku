
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 03: INVENTORY STOCK MANAGEMENT
-- =========================================


-- =========================================
-- 1. STOCK MOVEMENT TYPE
-- =========================================

DO $$
BEGIN
    CREATE TYPE public.inventory_movement_type AS ENUM (
        'initial_stock',
        'purchase',
        'sale',
        'waste',
        'adjustment',
        'stocktake',
        'return',
        'transfer_in',
        'transfer_out'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;


-- =========================================
-- 2. STOCK MOVEMENTS
-- =========================================

CREATE TABLE public.inventory_stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    inventory_item_id UUID NOT NULL,

    movement_type public.inventory_movement_type NOT NULL,

    quantity_change NUMERIC(18, 4) NOT NULL,

    unit_cost NUMERIC(18, 4),
    total_cost NUMERIC(18, 4),

    reference_type TEXT,
    reference_id UUID,

    notes TEXT,

    performed_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_stock_movements_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_stock_movements_nonzero_quantity
        CHECK (quantity_change <> 0),

    CONSTRAINT inventory_stock_movements_cost_nonnegative
        CHECK (
            (unit_cost IS NULL OR unit_cost >= 0)
            AND
            (total_cost IS NULL OR total_cost >= 0)
        )
);


-- =========================================
-- 3. STOCK ADJUSTMENTS
-- =========================================

CREATE TABLE public.inventory_stock_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    inventory_item_id UUID NOT NULL,

    adjustment_number TEXT NOT NULL,

    adjustment_type TEXT NOT NULL DEFAULT 'correction',

    quantity_before NUMERIC(18, 4) NOT NULL,
    quantity_after NUMERIC(18, 4) NOT NULL,

    quantity_change NUMERIC(18, 4)
        GENERATED ALWAYS AS (
            quantity_after - quantity_before
        ) STORED,

    reason TEXT NOT NULL,

    notes TEXT,

    status TEXT NOT NULL DEFAULT 'draft',

    movement_id UUID
        REFERENCES public.inventory_stock_movements(id)
        ON DELETE RESTRICT,

    created_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    approved_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    approved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_stock_adjustments_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_stock_adjustments_number_unique
        UNIQUE (restaurant_id, adjustment_number),

    CONSTRAINT inventory_stock_adjustments_type_check
        CHECK (
            adjustment_type IN (
                'correction',
                'damage',
                'loss',
                'found',
                'other'
            )
        ),

    CONSTRAINT inventory_stock_adjustments_status_check
        CHECK (
            status IN (
                'draft',
                'approved',
                'cancelled'
            )
        ),

    CONSTRAINT inventory_stock_adjustments_reason_not_empty
        CHECK (LENGTH(TRIM(reason)) > 0),

    CONSTRAINT inventory_stock_adjustments_quantity_nonnegative
        CHECK (
            quantity_before >= 0
            AND quantity_after >= 0
        ),

    CONSTRAINT inventory_stock_adjustments_approval_check
        CHECK (
            (status = 'approved' AND approved_at IS NOT NULL)
            OR status <> 'approved'
        )
);


-- =========================================
-- 4. STOCKTAKES
-- =========================================

CREATE TABLE public.inventory_stocktakes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    stocktake_number TEXT NOT NULL,

    title TEXT NOT NULL,

    description TEXT,

    status TEXT NOT NULL DEFAULT 'draft',

    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    notes TEXT,

    created_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    completed_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_stocktakes_number_unique
    UNIQUE (restaurant_id, stocktake_number),

    CONSTRAINT inventory_stocktakes_unique_id_restaurant
    UNIQUE (id, restaurant_id),

    CONSTRAINT inventory_stocktakes_status_check
        CHECK (
            status IN (
                'draft',
                'in_progress',
                'completed',
                'cancelled'
            )
        ),

    CONSTRAINT inventory_stocktakes_title_not_empty
        CHECK (LENGTH(TRIM(title)) > 0)
);


-- =========================================
-- 5. STOCKTAKE ITEMS
-- =========================================

CREATE TABLE public.inventory_stocktake_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    stocktake_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    system_quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,

    counted_quantity NUMERIC(18, 4),

    difference_quantity NUMERIC(18, 4)
        GENERATED ALWAYS AS (
            CASE
                WHEN counted_quantity IS NULL THEN NULL
                ELSE counted_quantity - system_quantity
            END
        ) STORED,

    notes TEXT,

    counted_by UUID REFERENCES auth.users(id)
        ON DELETE SET NULL,

    counted_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_stocktake_items_stocktake_restaurant_fk
        FOREIGN KEY (stocktake_id, restaurant_id)
        REFERENCES public.inventory_stocktakes(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT inventory_stocktake_items_item_restaurant_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_stocktake_items_unique_item
        UNIQUE (stocktake_id, inventory_item_id),

    CONSTRAINT inventory_stocktake_items_quantity_nonnegative
        CHECK (
            system_quantity >= 0
            AND (
                counted_quantity IS NULL
                OR counted_quantity >= 0
            )
        )
);


-- =========================================
-- 6. INDEXES
-- =========================================

CREATE INDEX idx_inventory_stock_movements_restaurant
    ON public.inventory_stock_movements(restaurant_id);

CREATE INDEX idx_inventory_stock_movements_item
    ON public.inventory_stock_movements(
        restaurant_id,
        inventory_item_id,
        created_at DESC
    );

CREATE INDEX idx_inventory_stock_movements_reference
    ON public.inventory_stock_movements(reference_type, reference_id);

CREATE INDEX idx_inventory_stock_adjustments_restaurant
    ON public.inventory_stock_adjustments(restaurant_id);

CREATE INDEX idx_inventory_stock_adjustments_item
    ON public.inventory_stock_adjustments(
        restaurant_id,
        inventory_item_id
    );

CREATE INDEX idx_inventory_stock_adjustments_status
    ON public.inventory_stock_adjustments(restaurant_id, status);

CREATE INDEX idx_inventory_stocktakes_restaurant
    ON public.inventory_stocktakes(restaurant_id);

CREATE INDEX idx_inventory_stocktakes_status
    ON public.inventory_stocktakes(restaurant_id, status);

CREATE INDEX idx_inventory_stocktake_items_stocktake
    ON public.inventory_stocktake_items(stocktake_id);

CREATE INDEX idx_inventory_stocktake_items_item
    ON public.inventory_stocktake_items(
        restaurant_id,
        inventory_item_id
    );


-- =========================================
-- 7. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_inventory_stock_adjustments_updated_at
BEFORE UPDATE ON public.inventory_stock_adjustments
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_inventory_stocktakes_updated_at
BEFORE UPDATE ON public.inventory_stocktakes
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_inventory_stocktake_items_updated_at
BEFORE UPDATE ON public.inventory_stocktake_items
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 8. INVENTORY PERMISSIONS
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
    'inventory.stock.view',
    'inventory',
    'View Inventory Stock',
    'View inventory balances and stock movement history',
    FALSE
),
(
    'inventory.stock.create',
    'inventory',
    'Create Stock Movements',
    'Record stock movements and initial stock',
    FALSE
),
(
    'inventory.stock.adjust',
    'inventory',
    'Adjust Inventory Stock',
    'Create and approve inventory stock adjustments',
    FALSE
),
(
    'inventory.stocktake.view',
    'inventory',
    'View Stocktakes',
    'View inventory stocktake sessions',
    FALSE
),
(
    'inventory.stocktake.create',
    'inventory',
    'Create Stocktakes',
    'Create and manage inventory stocktake sessions',
    FALSE
),
(
    'inventory.stocktake.complete',
    'inventory',
    'Complete Stocktakes',
    'Complete stocktake sessions and reconcile stock',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 9. ENABLE ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.inventory_stock_movements
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_stock_adjustments
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_stocktakes
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_stocktake_items
    ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 10. STOCK MOVEMENT POLICIES
-- =========================================

CREATE POLICY "inventory_stock_movements_select"
ON public.inventory_stock_movements
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.view'
    )
);

CREATE POLICY "inventory_stock_movements_insert"
ON public.inventory_stock_movements
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.create'
    )
);


-- =========================================
-- 11. STOCK ADJUSTMENT POLICIES
-- =========================================

CREATE POLICY "inventory_stock_adjustments_select"
ON public.inventory_stock_adjustments
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.view'
    )
);

CREATE POLICY "inventory_stock_adjustments_insert"
ON public.inventory_stock_adjustments
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.adjust'
    )
);

CREATE POLICY "inventory_stock_adjustments_update"
ON public.inventory_stock_adjustments
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.adjust'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.adjust'
    )
);


-- =========================================
-- 12. STOCKTAKE POLICIES
-- =========================================

CREATE POLICY "inventory_stocktakes_select"
ON public.inventory_stocktakes
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.view'
    )
);

CREATE POLICY "inventory_stocktakes_insert"
ON public.inventory_stocktakes
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
);

CREATE POLICY "inventory_stocktakes_update"
ON public.inventory_stocktakes
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
);


-- =========================================
-- 13. STOCKTAKE ITEM POLICIES
-- =========================================

CREATE POLICY "inventory_stocktake_items_select"
ON public.inventory_stocktake_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.view'
    )
);

CREATE POLICY "inventory_stocktake_items_insert"
ON public.inventory_stocktake_items
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
);

CREATE POLICY "inventory_stocktake_items_update"
ON public.inventory_stocktake_items
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stocktake.create'
    )
);


-- =========================================
-- END MIGRATION 03
-- =========================================
