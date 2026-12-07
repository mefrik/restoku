
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 08
-- INVENTORY STOCK PROCESSING
-- =========================================

-- =========================================
-- 0. SUPPORT NEGATIVE SYSTEM STOCK
-- =========================================

ALTER TABLE public.inventory_stock_adjustments
DROP CONSTRAINT inventory_stock_adjustments_quantity_nonnegative;

ALTER TABLE public.inventory_stock_adjustments
ADD CONSTRAINT inventory_stock_adjustments_quantity_valid
CHECK (quantity_after >= 0);


ALTER TABLE public.inventory_stocktake_items
DROP CONSTRAINT inventory_stocktake_items_quantity_nonnegative;

ALTER TABLE public.inventory_stocktake_items
ADD CONSTRAINT inventory_stocktake_items_quantity_valid
CHECK (
    counted_quantity IS NULL
    OR counted_quantity >= 0
);


-- =========================================
-- 1. APPROVE STOCK ADJUSTMENT
-- =========================================

CREATE OR REPLACE FUNCTION public.approve_inventory_stock_adjustment(
    p_adjustment_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_adjustment RECORD;
    v_current_quantity NUMERIC(14,4);
    v_average_cost NUMERIC(14,4);
    v_quantity_change NUMERIC(14,4);
    v_movement_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT *
    INTO v_adjustment
    FROM public.inventory_stock_adjustments
    WHERE id = p_adjustment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock adjustment not found';
    END IF;

    IF NOT private.has_restaurant_permission(
        v_adjustment.restaurant_id,
        'inventory.stock.adjust'
    ) THEN
        RAISE EXCEPTION 'Permission denied';
    END IF;

    IF v_adjustment.status <> 'draft' THEN
        RAISE EXCEPTION 'Adjustment is not in draft status';
    END IF;

    -- Ensure balance row exists

    INSERT INTO public.inventory_stock_balances (
        restaurant_id,
        inventory_item_id
    )
    VALUES (
        v_adjustment.restaurant_id,
        v_adjustment.inventory_item_id
    )
    ON CONFLICT (restaurant_id, inventory_item_id)
    DO NOTHING;

    -- Lock current balance

    SELECT
        quantity_on_hand,
        average_unit_cost
    INTO
        v_current_quantity,
        v_average_cost
    FROM public.inventory_stock_balances
    WHERE restaurant_id = v_adjustment.restaurant_id
      AND inventory_item_id = v_adjustment.inventory_item_id
    FOR UPDATE;

    -- Prevent stale adjustment

    IF v_current_quantity <> v_adjustment.quantity_before THEN
        RAISE EXCEPTION
            'Stock has changed since adjustment was created. Refresh the adjustment first.';
    END IF;

    v_quantity_change :=
        v_adjustment.quantity_after - v_current_quantity;

    IF v_quantity_change = 0 THEN
        RAISE EXCEPTION 'Adjustment has no quantity difference';
    END IF;

    -- Create stock movement

    INSERT INTO public.inventory_stock_movements (
        restaurant_id,
        inventory_item_id,
        movement_type,
        quantity_change,
        unit_cost,
        total_cost,
        reference_type,
        reference_id,
        notes,
        performed_by
    )
    VALUES (
        v_adjustment.restaurant_id,
        v_adjustment.inventory_item_id,
        'adjustment',
        v_quantity_change,
        v_average_cost,
        ABS(v_quantity_change) * v_average_cost,
        'stock_adjustment',
        v_adjustment.id,
        COALESCE(v_adjustment.notes, v_adjustment.reason),
        auth.uid()
    )
    RETURNING id INTO v_movement_id;

    -- Approve adjustment

    UPDATE public.inventory_stock_adjustments
    SET
        quantity_change = v_quantity_change,
        movement_id = v_movement_id,
        status = 'approved',
        approved_by = auth.uid(),
        approved_at = NOW(),
        updated_at = NOW()
    WHERE id = p_adjustment_id;

    RETURN v_movement_id;
END;
$$;


-- =========================================
-- 2. COMPLETE STOCKTAKE
-- =========================================

CREATE OR REPLACE FUNCTION public.complete_inventory_stocktake(
    p_stocktake_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_stocktake RECORD;
    v_item RECORD;
    v_current_quantity NUMERIC(14,4);
    v_average_cost NUMERIC(14,4);
    v_difference NUMERIC(14,4);
    v_movement_count INTEGER := 0;
    v_movement_id UUID;
    v_item_count INTEGER := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT *
    INTO v_stocktake
    FROM public.inventory_stocktakes
    WHERE id = p_stocktake_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stocktake not found';
    END IF;

    IF NOT private.has_restaurant_permission(
        v_stocktake.restaurant_id,
        'inventory.stocktake.complete'
    ) THEN
        RAISE EXCEPTION 'Permission denied';
    END IF;

    IF v_stocktake.status <> 'in_progress' THEN
        RAISE EXCEPTION 'Stocktake must be in progress';
    END IF;

    -- Lock and process stocktake items

    FOR v_item IN
        SELECT *
        FROM public.inventory_stocktake_items
        WHERE stocktake_id = p_stocktake_id
          AND restaurant_id = v_stocktake.restaurant_id
        ORDER BY inventory_item_id
        FOR UPDATE
    LOOP
        v_item_count := v_item_count + 1;

        IF v_item.counted_quantity IS NULL THEN
            RAISE EXCEPTION
                'Some inventory items have not been counted';
        END IF;

        -- Ensure balance row exists

        INSERT INTO public.inventory_stock_balances (
            restaurant_id,
            inventory_item_id
        )
        VALUES (
            v_stocktake.restaurant_id,
            v_item.inventory_item_id
        )
        ON CONFLICT (restaurant_id, inventory_item_id)
        DO NOTHING;

        -- Lock current balance

        SELECT
            quantity_on_hand,
            average_unit_cost
        INTO
            v_current_quantity,
            v_average_cost
        FROM public.inventory_stock_balances
        WHERE restaurant_id = v_stocktake.restaurant_id
          AND inventory_item_id = v_item.inventory_item_id
        FOR UPDATE;

        -- Prevent processing if stock changed
        -- after the stocktake snapshot

        IF v_current_quantity <> v_item.system_quantity THEN
            RAISE EXCEPTION
                'Stock changed during stocktake for inventory item %',
                v_item.inventory_item_id;
        END IF;

        -- Calculate difference

        v_difference :=
            v_item.counted_quantity - v_current_quantity;

        -- Create movement only when difference exists

        IF v_difference <> 0 THEN

            INSERT INTO public.inventory_stock_movements (
                restaurant_id,
                inventory_item_id,
                movement_type,
                quantity_change,
                unit_cost,
                total_cost,
                reference_type,
                reference_id,
                notes,
                performed_by
            )
            VALUES (
                v_stocktake.restaurant_id,
                v_item.inventory_item_id,
                'stocktake',
                v_difference,
                v_average_cost,
                ABS(v_difference) * v_average_cost,
                'stocktake',
                v_stocktake.id,
                'Stocktake adjustment',
                auth.uid()
            )
            RETURNING id INTO v_movement_id;

            v_movement_count := v_movement_count + 1;

        END IF;

        -- Save calculated difference

        UPDATE public.inventory_stocktake_items
        SET
            difference_quantity = v_difference,
            updated_at = NOW()
        WHERE id = v_item.id;

    END LOOP;

    IF v_item_count = 0 THEN
        RAISE EXCEPTION 'Stocktake has no inventory items';
    END IF;

    -- Complete stocktake

    UPDATE public.inventory_stocktakes
    SET
        status = 'completed',
        completed_at = NOW(),
        completed_by = auth.uid(),
        updated_at = NOW()
    WHERE id = p_stocktake_id;

    RETURN v_movement_count;
END;
$$;


-- =========================================
-- 3. FUNCTION SECURITY
-- =========================================

REVOKE ALL
ON FUNCTION public.approve_inventory_stock_adjustment(UUID)
FROM PUBLIC;

REVOKE ALL
ON FUNCTION public.approve_inventory_stock_adjustment(UUID)
FROM anon;

GRANT EXECUTE
ON FUNCTION public.approve_inventory_stock_adjustment(UUID)
TO authenticated;


REVOKE ALL
ON FUNCTION public.complete_inventory_stocktake(UUID)
FROM PUBLIC;

REVOKE ALL
ON FUNCTION public.complete_inventory_stocktake(UUID)
FROM anon;

GRANT EXECUTE
ON FUNCTION public.complete_inventory_stocktake(UUID)
TO authenticated;
