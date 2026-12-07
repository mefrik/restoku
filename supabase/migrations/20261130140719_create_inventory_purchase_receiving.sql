
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 09
-- INVENTORY PURCHASE RECEIVING
-- =========================================


-- =========================================
-- 1. PURCHASE RECEIPTS
-- =========================================

CREATE TABLE public.inventory_purchase_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    purchase_id UUID NOT NULL,

    idempotency_key UUID NOT NULL,
    request_payload JSONB NOT NULL,

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    received_by UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_purchase_receipts_idempotency_unique
      UNIQUE (restaurant_id, idempotency_key),

    CONSTRAINT inventory_purchase_receipts_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT inventory_purchase_receipts_purchase_fk
        FOREIGN KEY (purchase_id, restaurant_id)
        REFERENCES public.inventory_purchases(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_receipts_restaurant_fk
        FOREIGN KEY (restaurant_id)
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE
);


-- =========================================
-- 2. PURCHASE RECEIPT ITEMS
-- =========================================

CREATE TABLE public.inventory_purchase_receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    receipt_id UUID NOT NULL,

    purchase_item_id UUID NOT NULL,

    movement_id UUID NOT NULL,

    received_quantity NUMERIC(14,4) NOT NULL
        CHECK (received_quantity > 0),

    stock_quantity NUMERIC(14,4) NOT NULL
        CHECK (stock_quantity > 0),

    unit_cost NUMERIC(14,4) NOT NULL DEFAULT 0
        CHECK (unit_cost >= 0),

    total_cost NUMERIC(18,4) NOT NULL DEFAULT 0
        CHECK (total_cost >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_purchase_receipt_items_receipt_fk
        FOREIGN KEY (receipt_id, restaurant_id)
        REFERENCES public.inventory_purchase_receipts(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_receipt_items_purchase_item_fk
        FOREIGN KEY (purchase_item_id, restaurant_id)
        REFERENCES public.inventory_purchase_items(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_receipt_items_movement_fk
        FOREIGN KEY (movement_id, restaurant_id)
        REFERENCES public.inventory_stock_movements(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_purchase_receipt_items_unique
        UNIQUE (receipt_id, purchase_item_id)
);


-- =========================================
-- 3. INDEXES
-- =========================================

CREATE INDEX idx_inventory_purchase_receipts_purchase
ON public.inventory_purchase_receipts(
    restaurant_id,
    purchase_id,
    received_at DESC
);

CREATE INDEX idx_inventory_purchase_receipt_items_receipt
ON public.inventory_purchase_receipt_items(receipt_id);

CREATE INDEX idx_inventory_purchase_receipt_items_purchase_item
ON public.inventory_purchase_receipt_items(
    restaurant_id,
    purchase_item_id
);

CREATE INDEX idx_inventory_purchase_receipt_items_movement
ON public.inventory_purchase_receipt_items(movement_id);


-- =========================================
-- 4. ROW LEVEL SECURITY
-- =========================================

ALTER TABLE public.inventory_purchase_receipts
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_purchase_receipt_items
ENABLE ROW LEVEL SECURITY;


CREATE POLICY inventory_purchase_receipts_select
ON public.inventory_purchase_receipts
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.view'
    )
);


CREATE POLICY inventory_purchase_receipt_items_select
ON public.inventory_purchase_receipt_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'inventory.purchase.view'
    )
);


-- =========================================
-- 5. RECEIVE PURCHASE FUNCTION
-- =========================================


CREATE OR REPLACE FUNCTION public.receive_inventory_purchase(
    p_purchase_id UUID,
    p_receipts JSONB,
    p_idempotency_key UUID,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_purchase RECORD;
    v_item RECORD;
    v_inventory_item RECORD;
    v_existing_receipt RECORD;
    v_receipt JSONB;

    v_receipt_id UUID;
    v_movement_id UUID;

    v_request_payload JSONB;
    v_normalized_receipts JSONB;

    v_received_quantity NUMERIC(14,4);
    v_stock_quantity NUMERIC(14,4);
    v_new_received_quantity NUMERIC(14,4);

    v_line_base NUMERIC(18,4);
    v_total_line_base NUMERIC(18,4);
    v_allocated_document_cost NUMERIC(18,4);

    v_unit_cost NUMERIC(14,4);
    v_total_cost NUMERIC(18,4);

    v_all_received BOOLEAN;
BEGIN

    -- Authentication

    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Validate idempotency key

    IF p_idempotency_key IS NULL THEN
        RAISE EXCEPTION 'Idempotency key is required';
    END IF;

    -- Validate receipt input

    IF p_receipts IS NULL
       OR jsonb_typeof(p_receipts) <> 'array'
       OR jsonb_array_length(p_receipts) = 0
    THEN
        RAISE EXCEPTION 'Receipt items must be a non-empty JSON array';
    END IF;

    -- Normalize request for consistent comparison

    SELECT COALESCE(
        jsonb_agg(
            value ORDER BY value->>'purchase_item_id'
        ),
        '[]'::JSONB
    )
    INTO v_normalized_receipts
    FROM jsonb_array_elements(p_receipts);

    v_request_payload := jsonb_build_object(
        'receipts', v_normalized_receipts,
        'notes', p_notes
    );

    -- Lock purchase document

    SELECT *
    INTO v_purchase
    FROM public.inventory_purchases
    WHERE id = p_purchase_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Purchase not found';
    END IF;

    -- Permission check

    IF NOT private.has_restaurant_permission(
        v_purchase.restaurant_id,
        'inventory.purchase.receive'
    ) THEN
        RAISE EXCEPTION 'Permission denied';
    END IF;

    -- Serialize requests using the same idempotency key

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            v_purchase.restaurant_id::TEXT
            || ':'
            || p_idempotency_key::TEXT,
            0
        )
    );

    -- Check whether this request has already been processed

    SELECT *
    INTO v_existing_receipt
    FROM public.inventory_purchase_receipts
    WHERE restaurant_id = v_purchase.restaurant_id
      AND idempotency_key = p_idempotency_key;

    IF FOUND THEN

        IF v_existing_receipt.purchase_id <> p_purchase_id
           OR v_existing_receipt.request_payload
                <> v_request_payload
        THEN
            RAISE EXCEPTION
                'Idempotency key has already been used with a different request';
        END IF;

        -- Return the original receipt without adding stock again

        RETURN v_existing_receipt.id;

    END IF;

    -- Validate purchase status

    IF v_purchase.status NOT IN (
        'ordered',
        'partially_received'
    ) THEN
        RAISE EXCEPTION
            'Purchase cannot be received in its current status';
    END IF;

    -- Prevent duplicate purchase item IDs

    IF (
        SELECT COUNT(*)
        FROM jsonb_array_elements(p_receipts)
    ) <> (
        SELECT COUNT(DISTINCT value->>'purchase_item_id')
        FROM jsonb_array_elements(p_receipts)
    ) THEN
        RAISE EXCEPTION 'Duplicate purchase item in receipt';
    END IF;

    -- Validate total purchase line base

    SELECT COALESCE(
        SUM(
            quantity * unit_price
            - discount_amount
            + tax_amount
        ),
        0
    )
    INTO v_total_line_base
    FROM public.inventory_purchase_items
    WHERE purchase_id = p_purchase_id
      AND restaurant_id = v_purchase.restaurant_id;

    IF v_total_line_base <= 0 THEN
        RAISE EXCEPTION 'Purchase has no valid item cost';
    END IF;

    IF ABS(v_total_line_base - v_purchase.subtotal) > 0.01 THEN
    RAISE EXCEPTION
        'Purchase subtotal does not match purchase item totals. Expected: %, Actual: %',
        v_purchase.subtotal,
        v_total_line_base;
    END IF;

    -- Create receipt header

    INSERT INTO public.inventory_purchase_receipts (
        restaurant_id,
        purchase_id,
        idempotency_key,
        request_payload,
        received_by,
        notes
    )
    VALUES (
        v_purchase.restaurant_id,
        p_purchase_id,
        p_idempotency_key,
        v_request_payload,
        auth.uid(),
        p_notes
    )
    RETURNING id INTO v_receipt_id;

    -- Process receipt items in stable order

    FOR v_receipt IN
        SELECT value
        FROM jsonb_array_elements(p_receipts)
        ORDER BY value->>'purchase_item_id'
    LOOP

        -- Validate required fields

        IF NOT (
            v_receipt ? 'purchase_item_id'
            AND v_receipt ? 'quantity'
        ) THEN
            RAISE EXCEPTION
                'Each receipt item requires purchase_item_id and quantity';
        END IF;

        IF jsonb_typeof(v_receipt->'purchase_item_id') <> 'string' THEN
            RAISE EXCEPTION 'Purchase item ID must be a UUID string';
        END IF;

        IF jsonb_typeof(v_receipt->'quantity') <> 'number' THEN
            RAISE EXCEPTION 'Receipt quantity must be numeric';
        END IF;

        v_received_quantity :=
            (v_receipt->>'quantity')::NUMERIC;

        IF v_received_quantity <= 0 THEN
            RAISE EXCEPTION
                'Received quantity must be greater than zero';
        END IF;

        -- Lock purchase item

        SELECT *
        INTO v_item
        FROM public.inventory_purchase_items
        WHERE id = (v_receipt->>'purchase_item_id')::UUID
          AND purchase_id = p_purchase_id
          AND restaurant_id = v_purchase.restaurant_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Purchase item does not belong to this purchase';
        END IF;

        -- Validate remaining quantity

        v_new_received_quantity :=
            v_item.received_quantity + v_received_quantity;

        IF v_new_received_quantity > v_item.quantity THEN
            RAISE EXCEPTION
                'Received quantity exceeds remaining purchase quantity for item %',
                v_item.id;
        END IF;

        -- Validate inventory item

        SELECT
            id,
            is_stock_tracked
        INTO v_inventory_item
        FROM public.inventory_items
        WHERE id = v_item.inventory_item_id
          AND restaurant_id = v_purchase.restaurant_id;

        IF NOT FOUND OR NOT v_inventory_item.is_stock_tracked THEN
            RAISE EXCEPTION
                'Inventory item is not stock tracked or does not exist';
        END IF;

        -- Convert purchase unit to stock unit

        v_stock_quantity :=
            v_received_quantity * v_item.conversion_to_stock_unit;

        -- Calculate purchase line base cost

        v_line_base :=
            v_item.quantity * v_item.unit_price
            - v_item.discount_amount
            + v_item.tax_amount;

        -- Allocate document-level costs proportionally

        v_allocated_document_cost :=
            (
                v_purchase.tax_amount
                - v_purchase.discount_amount
                + v_purchase.additional_cost
            )
            * (v_line_base / v_total_line_base);

        -- Calculate cost per stock unit

        v_total_cost :=
            (
                v_line_base + v_allocated_document_cost
            )
            / (
                v_item.quantity
                * v_item.conversion_to_stock_unit
            )
            * v_stock_quantity;

        v_unit_cost :=
            v_total_cost / v_stock_quantity;

        -- Validate calculated purchase cost

          IF v_total_cost < 0 OR v_unit_cost < 0 THEN
              RAISE EXCEPTION
                  'Calculated purchase cost cannot be negative';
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
            v_purchase.restaurant_id,
            v_item.inventory_item_id,
            'purchase',
            v_stock_quantity,
            v_unit_cost,
            v_total_cost,
            'purchase_receipt',
            v_receipt_id,
            'Purchase receiving',
            auth.uid()
        )
        RETURNING id INTO v_movement_id;

        -- Save receipt detail

        INSERT INTO public.inventory_purchase_receipt_items (
            restaurant_id,
            receipt_id,
            purchase_item_id,
            movement_id,
            received_quantity,
            stock_quantity,
            unit_cost,
            total_cost
        )
        VALUES (
            v_purchase.restaurant_id,
            v_receipt_id,
            v_item.id,
            v_movement_id,
            v_received_quantity,
            v_stock_quantity,
            v_unit_cost,
            v_total_cost
        );

        -- Update cumulative received quantity

        UPDATE public.inventory_purchase_items
        SET
            received_quantity = v_new_received_quantity,
            movement_id = v_movement_id,
            updated_at = NOW()
        WHERE id = v_item.id;

    END LOOP;

    -- Determine whether all purchase items are fully received

    SELECT NOT EXISTS (
        SELECT 1
        FROM public.inventory_purchase_items
        WHERE purchase_id = p_purchase_id
          AND restaurant_id = v_purchase.restaurant_id
          AND received_quantity < quantity
    )
    INTO v_all_received;

    -- Update purchase status

    UPDATE public.inventory_purchases
    SET
        status = CASE
            WHEN v_all_received
                THEN 'received'::public.inventory_purchase_status
            ELSE 'partially_received'::public.inventory_purchase_status
        END,

        received_at = CASE
            WHEN v_all_received THEN NOW()
            ELSE NULL
        END,

        received_by = CASE
            WHEN v_all_received THEN auth.uid()
            ELSE NULL
        END,

        updated_at = NOW()
    WHERE id = p_purchase_id;

    RETURN v_receipt_id;

END;
$$;



-- =========================================
-- 6. FUNCTION SECURITY
-- =========================================

REVOKE ALL
ON FUNCTION public.receive_inventory_purchase(UUID, JSONB, UUID, TEXT)
FROM PUBLIC;

REVOKE ALL
ON FUNCTION public.receive_inventory_purchase(UUID, JSONB, UUID, TEXT)
FROM anon;

GRANT EXECUTE
ON FUNCTION public.receive_inventory_purchase(UUID, JSONB, UUID, TEXT)
TO authenticated;
