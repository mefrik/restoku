
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 07
-- STOCK BALANCE & ATOMIC INVENTORY
-- =========================================


-- =========================================
-- 1. INVENTORY SETTINGS
-- =========================================

CREATE TABLE public.inventory_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL UNIQUE
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    insufficient_stock_policy TEXT NOT NULL DEFAULT 'block'
        CHECK (
            insufficient_stock_policy IN ('block', 'warn')
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =========================================
-- 2. STOCK BALANCE
-- =========================================

CREATE TABLE public.inventory_stock_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    inventory_item_id UUID NOT NULL,

    quantity_on_hand NUMERIC(14,4) NOT NULL DEFAULT 0,

    average_unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0,

    total_stock_value NUMERIC(18,4) NOT NULL DEFAULT 0,

    last_movement_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_stock_balances_unique_item
        UNIQUE (restaurant_id, inventory_item_id),

    CONSTRAINT inventory_stock_balances_item_fk
        FOREIGN KEY (inventory_item_id, restaurant_id)
        REFERENCES public.inventory_items(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT inventory_stock_balances_cost_nonnegative
        CHECK (
            average_unit_cost >= 0
            AND total_stock_value >= 0
        )
);


-- =========================================
-- 3. INDEXES
-- =========================================

CREATE INDEX idx_inventory_settings_restaurant
ON public.inventory_settings(restaurant_id);

CREATE INDEX idx_inventory_stock_balances_restaurant
ON public.inventory_stock_balances(restaurant_id);

CREATE INDEX idx_inventory_stock_balances_item
ON public.inventory_stock_balances(inventory_item_id);

CREATE INDEX idx_inventory_stock_balances_quantity
ON public.inventory_stock_balances(restaurant_id, quantity_on_hand);


-- =========================================
-- 4. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_inventory_settings_updated_at
BEFORE UPDATE ON public.inventory_settings
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


CREATE TRIGGER set_inventory_stock_balances_updated_at
BEFORE UPDATE ON public.inventory_stock_balances
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();


-- =========================================
-- 5. PERMISSIONS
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
    'inventory.settings.view',
    'inventory',
    'View Inventory Settings',
    'Melihat pengaturan inventaris',
    TRUE
),
(
    'inventory.settings.update',
    'inventory',
    'Update Inventory Settings',
    'Mengubah pengaturan inventaris',
    TRUE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 6. ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.inventory_settings
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_stock_balances
ENABLE ROW LEVEL SECURITY;


-- SETTINGS SELECT

CREATE POLICY inventory_settings_select
ON public.inventory_settings
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.settings.view'
    )
);


-- SETTINGS INSERT

CREATE POLICY inventory_settings_insert
ON public.inventory_settings
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.settings.update'
    )
);


-- SETTINGS UPDATE

CREATE POLICY inventory_settings_update
ON public.inventory_settings
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.settings.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.settings.update'
    )
);


-- STOCK BALANCE SELECT

CREATE POLICY inventory_stock_balances_select
ON public.inventory_stock_balances
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.stock.view'
    )
);


-- =========================================
-- 7. ATOMIC STOCK MOVEMENT FUNCTION
-- =========================================

CREATE OR REPLACE FUNCTION private.apply_inventory_stock_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_stock_policy TEXT;
    v_is_stock_tracked BOOLEAN;
    v_new_quantity NUMERIC(14,4);
BEGIN

    -- Check whether item tracks stock

    SELECT is_stock_tracked
    INTO v_is_stock_tracked
    FROM public.inventory_items
    WHERE id = NEW.inventory_item_id
      AND restaurant_id = NEW.restaurant_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inventory item not found';
    END IF;

    IF NOT v_is_stock_tracked THEN
        RAISE EXCEPTION 'Inventory item is not stock tracked';
    END IF;


    -- Validate movement direction

    IF NEW.movement_type IN (
        'initial_stock',
        'purchase',
        'return',
        'transfer_in'
    ) AND NEW.quantity_change <= 0 THEN
        RAISE EXCEPTION
            'This movement type requires a positive quantity';
    END IF;

    IF NEW.movement_type IN (
        'sale',
        'waste',
        'transfer_out'
    ) AND NEW.quantity_change >= 0 THEN
        RAISE EXCEPTION
            'This movement type requires a negative quantity';
    END IF;


    -- Get stock policy

    SELECT insufficient_stock_policy
    INTO v_stock_policy
    FROM public.inventory_settings
    WHERE restaurant_id = NEW.restaurant_id;

    v_stock_policy := COALESCE(v_stock_policy, 'block');


    -- Atomic stock balance update

    INSERT INTO public.inventory_stock_balances (
        restaurant_id,
        inventory_item_id,
        quantity_on_hand,
        average_unit_cost,
        total_stock_value,
        last_movement_at
    )
    VALUES (
        NEW.restaurant_id,
        NEW.inventory_item_id,
        NEW.quantity_change,
        COALESCE(NEW.unit_cost, 0),
        ABS(NEW.quantity_change) * COALESCE(NEW.unit_cost, 0),
        NEW.created_at
    )

    ON CONFLICT (restaurant_id, inventory_item_id)

    DO UPDATE SET

        quantity_on_hand =
            public.inventory_stock_balances.quantity_on_hand
            + EXCLUDED.quantity_on_hand,

        average_unit_cost =
            CASE
                WHEN EXCLUDED.quantity_on_hand > 0
                     AND EXCLUDED.average_unit_cost > 0
                THEN
                    CASE
                        WHEN public.inventory_stock_balances.quantity_on_hand > 0
                        THEN
                            (
                                public.inventory_stock_balances.quantity_on_hand
                                * public.inventory_stock_balances.average_unit_cost
                                +
                                EXCLUDED.quantity_on_hand
                                * EXCLUDED.average_unit_cost
                            )
                            /
                            (
                                public.inventory_stock_balances.quantity_on_hand
                                + EXCLUDED.quantity_on_hand
                            )
                        ELSE
                            EXCLUDED.average_unit_cost
                    END
                ELSE
                    public.inventory_stock_balances.average_unit_cost
            END,

        last_movement_at = EXCLUDED.last_movement_at,

        updated_at = NOW()

    RETURNING quantity_on_hand
    INTO v_new_quantity;


    -- Recalculate total stock value

    UPDATE public.inventory_stock_balances
    SET total_stock_value =
            GREATEST(quantity_on_hand, 0) * average_unit_cost
    WHERE restaurant_id = NEW.restaurant_id
      AND inventory_item_id = NEW.inventory_item_id;


    -- Prevent negative stock when policy is block

    IF v_stock_policy = 'block'
       AND v_new_quantity < 0
    THEN
        RAISE EXCEPTION
            'Insufficient stock. Available: %, requested change: %',
            v_new_quantity - NEW.quantity_change,
            ABS(NEW.quantity_change);
    END IF;


    RETURN NEW;

END;
$$;


-- =========================================
-- 8. STOCK MOVEMENT TRIGGER
-- =========================================

CREATE TRIGGER apply_inventory_stock_movement
AFTER INSERT ON public.inventory_stock_movements
FOR EACH ROW
EXECUTE FUNCTION private.apply_inventory_stock_movement();


-- =========================================
-- 9. FUNCTION SECURITY
-- =========================================

REVOKE ALL
ON FUNCTION private.apply_inventory_stock_movement()
FROM PUBLIC;

REVOKE ALL
ON FUNCTION private.apply_inventory_stock_movement()
FROM anon;

REVOKE ALL
ON FUNCTION private.apply_inventory_stock_movement()
FROM authenticated;
