
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 10
-- ORDER MANAGEMENT
-- =========================================


-- =========================================
-- 1. ENUMS
-- =========================================

CREATE TYPE public.order_status AS ENUM (
    'draft',
    'pending',
    'confirmed',
    'preparing',
    'ready',
    'completed',
    'cancelled'
);

CREATE TYPE public.order_service_type AS ENUM (
    'dine_in',
    'takeaway',
    'dine_in_packaged'
);


-- =========================================
-- 2. ORDERS
-- =========================================

CREATE TABLE public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id)
        ON DELETE CASCADE,

    order_number TEXT NOT NULL,

    order_status public.order_status NOT NULL
        DEFAULT 'draft',

    service_type public.order_service_type NOT NULL,

    table_name TEXT,

    customer_name TEXT,
    customer_phone TEXT,

    subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    service_charge NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    notes TEXT,

    created_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    confirmed_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    confirmed_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    cancelled_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    cancelled_at TIMESTAMPTZ,

    cancellation_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT orders_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT orders_unique_number
        UNIQUE (restaurant_id, order_number),

    CONSTRAINT orders_amount_nonnegative
        CHECK (
            subtotal >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
            AND service_charge >= 0
            AND total_amount >= 0
        ),

    CONSTRAINT orders_discount_valid
        CHECK (discount_amount <= subtotal),

    CONSTRAINT orders_confirmation_valid
        CHECK (
            order_status NOT IN (
                'confirmed',
                'preparing',
                'ready',
                'completed'
            )
            OR confirmed_at IS NOT NULL
        ),

    CONSTRAINT orders_completion_valid
        CHECK (
            order_status <> 'completed'
            OR completed_at IS NOT NULL
        ),

    CONSTRAINT orders_cancellation_valid
        CHECK (
            order_status <> 'cancelled'
            OR cancelled_at IS NOT NULL
        )
);


-- =========================================
-- 3. ORDER ITEMS
-- =========================================

CREATE TABLE public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,

    order_id UUID NOT NULL,

    menu_item_id UUID,

    -- Snapshot menu
    menu_item_name TEXT NOT NULL,
    menu_item_sku TEXT,

    quantity NUMERIC(12,3) NOT NULL DEFAULT 1,

    unit_price NUMERIC(14,2) NOT NULL,
    discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_items_order_fk
        FOREIGN KEY (order_id, restaurant_id)
        REFERENCES public.orders(id, restaurant_id)
        ON DELETE CASCADE,

    CONSTRAINT order_items_menu_item_fk
        FOREIGN KEY (menu_item_id, restaurant_id)
        REFERENCES public.menu_items(id, restaurant_id)
        ON DELETE SET NULL (menu_item_id),

    CONSTRAINT order_items_quantity_positive
        CHECK (quantity > 0),

    CONSTRAINT order_items_price_nonnegative
        CHECK (
            unit_price >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
        ),

    CONSTRAINT order_items_discount_valid
        CHECK (discount_amount <= quantity * unit_price)
);


-- =========================================
-- 4. INDEXES
-- =========================================

CREATE INDEX idx_orders_restaurant
    ON public.orders(restaurant_id);

CREATE INDEX idx_orders_status
    ON public.orders(restaurant_id, order_status);

CREATE INDEX idx_orders_created_at
    ON public.orders(restaurant_id, created_at DESC);

CREATE INDEX idx_order_items_order
    ON public.order_items(order_id);

CREATE INDEX idx_order_items_menu
    ON public.order_items(menu_item_id);


-- =========================================
-- 5. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_orders_updated_at
BEFORE UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_order_items_updated_at
BEFORE UPDATE ON public.order_items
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
    'order.view',
    'order',
    'View Orders',
    'Melihat daftar dan detail pesanan',
    FALSE
),
(
    'order.create',
    'order',
    'Create Orders',
    'Membuat pesanan baru',
    FALSE
),
(
    'order.update',
    'order',
    'Update Orders',
    'Mengubah pesanan yang masih dapat diedit',
    FALSE
),
(
    'order.confirm',
    'order',
    'Confirm Orders',
    'Mengonfirmasi pesanan',
    FALSE
),
(
    'order.complete',
    'order',
    'Complete Orders',
    'Menyelesaikan pesanan',
    FALSE
),
(
    'order.cancel',
    'order',
    'Cancel Orders',
    'Membatalkan pesanan',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 7. ENABLE RLS
-- =========================================

ALTER TABLE public.orders
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_items
ENABLE ROW LEVEL SECURITY;


-- =========================================
-- 8. ORDERS RLS POLICIES
-- =========================================

CREATE POLICY "Users can view orders"
ON public.orders
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.view'
    )
);

CREATE POLICY "Users can create orders"
ON public.orders
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.create'
    )
    AND (
        created_by IS NULL
        OR created_by = (SELECT auth.uid())
    )
);

CREATE POLICY "Users can update orders"
ON public.orders
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.update'
    )
);


-- =========================================
-- 9. ORDER ITEMS RLS POLICIES
-- =========================================

CREATE POLICY "Users can view order items"
ON public.order_items
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.view'
    )
);

CREATE POLICY "Users can create order items"
ON public.order_items
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.create'
    )
);

CREATE POLICY "Users can update order items"
ON public.order_items
FOR UPDATE
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.update'
    )
)
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.update'
    )
);
