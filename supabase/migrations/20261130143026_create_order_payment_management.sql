
-- =========================================
-- RESTOKU DATABASE
-- MIGRATION 12
-- ORDER PAYMENT MANAGEMENT
-- =========================================


-- =========================================
-- 1. ENUMS
-- =========================================

CREATE TYPE public.payment_method AS ENUM (
    'cash',
    'bank_transfer',
    'qris',
    'debit_card',
    'credit_card',
    'e_wallet',
    'other'
);

CREATE TYPE public.payment_status AS ENUM (
    'pending',
    'completed',
    'failed',
    'cancelled'
);

CREATE TYPE public.refund_status AS ENUM (
    'pending',
    'completed',
    'rejected',
    'cancelled'
);


-- =========================================
-- 2. ORDER PAYMENTS
-- =========================================

CREATE TABLE public.order_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    order_id UUID NOT NULL,

    payment_number TEXT NOT NULL,

    idempotency_key UUID NOT NULL,

    payment_method public.payment_method NOT NULL,

    payment_status public.payment_status NOT NULL
        DEFAULT 'pending',

    amount NUMERIC(14,2) NOT NULL,

    cash_received NUMERIC(14,2) NOT NULL DEFAULT 0,

    change_amount NUMERIC(14,2) NOT NULL DEFAULT 0,

    transaction_reference TEXT,

    payment_provider TEXT,

    paid_at TIMESTAMPTZ,

    notes TEXT,

    created_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_payments_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT order_payments_unique_number
        UNIQUE (restaurant_id, payment_number),

    CONSTRAINT order_payments_unique_idempotency
        UNIQUE (restaurant_id, idempotency_key),

    CONSTRAINT order_payments_order_fk
        FOREIGN KEY (order_id, restaurant_id)
        REFERENCES public.orders(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT order_payments_amount_positive
        CHECK (amount > 0),

    CONSTRAINT order_payments_cash_nonnegative
        CHECK (
            cash_received >= 0
            AND change_amount >= 0
        ),

    CONSTRAINT order_payments_cash_valid
        CHECK (
            (
                payment_method = 'cash'
                AND (
                    payment_status <> 'completed'
                    OR cash_received >= amount
                )
                AND change_amount =
                    GREATEST(cash_received - amount, 0)
            )
            OR
            (
                payment_method <> 'cash'
                AND cash_received = 0
                AND change_amount = 0
            )
        ),

    CONSTRAINT order_payments_completion_valid
        CHECK (
            payment_status <> 'completed'
            OR paid_at IS NOT NULL
        )
);


-- =========================================
-- 3. ORDER REFUNDS
-- =========================================

CREATE TABLE public.order_refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    restaurant_id UUID NOT NULL,
    payment_id UUID NOT NULL,

    refund_number TEXT NOT NULL,

    idempotency_key UUID NOT NULL,

    refund_status public.refund_status NOT NULL
        DEFAULT 'pending',

    refund_method public.payment_method NOT NULL,

    amount NUMERIC(14,2) NOT NULL,

    reason TEXT NOT NULL,

    transaction_reference TEXT,

    requested_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    processed_by UUID
        REFERENCES public.profiles(id)
        ON DELETE SET NULL,

    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    completed_at TIMESTAMPTZ,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT order_refunds_unique_id_restaurant
        UNIQUE (id, restaurant_id),

    CONSTRAINT order_refunds_unique_number
        UNIQUE (restaurant_id, refund_number),

    CONSTRAINT order_refunds_unique_idempotency
        UNIQUE (restaurant_id, idempotency_key),

    CONSTRAINT order_refunds_payment_fk
        FOREIGN KEY (payment_id, restaurant_id)
        REFERENCES public.order_payments(id, restaurant_id)
        ON DELETE RESTRICT,

    CONSTRAINT order_refunds_amount_positive
        CHECK (amount > 0),

    CONSTRAINT order_refunds_reason_not_empty
        CHECK (LENGTH(TRIM(reason)) > 0),

    CONSTRAINT order_refunds_completion_valid
        CHECK (
            refund_status <> 'completed'
            OR completed_at IS NOT NULL
        )
);


-- =========================================
-- 4. INDEXES
-- =========================================

CREATE INDEX idx_order_payments_order
    ON public.order_payments(order_id);

CREATE INDEX idx_order_payments_restaurant_status
    ON public.order_payments(
        restaurant_id,
        payment_status
    );

CREATE INDEX idx_order_payments_paid_at
    ON public.order_payments(
        restaurant_id,
        paid_at DESC
    );

CREATE INDEX idx_order_refunds_payment
    ON public.order_refunds(payment_id);

CREATE INDEX idx_order_refunds_restaurant_status
    ON public.order_refunds(
        restaurant_id,
        refund_status
    );

CREATE INDEX idx_order_refunds_requested_at
    ON public.order_refunds(
        restaurant_id,
        requested_at DESC
    );


-- =========================================
-- 5. UPDATED AT TRIGGERS
-- =========================================

CREATE TRIGGER set_order_payments_updated_at
BEFORE UPDATE ON public.order_payments
FOR EACH ROW
EXECUTE FUNCTION private.set_inventory_updated_at();

CREATE TRIGGER set_order_refunds_updated_at
BEFORE UPDATE ON public.order_refunds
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
    'order.payment.view',
    'order',
    'View Payments',
    'Melihat riwayat dan detail pembayaran pesanan',
    FALSE
),
(
    'order.payment.create',
    'order',
    'Create Payments',
    'Mencatat pembayaran pesanan',
    FALSE
),
(
    'order.payment.update',
    'order',
    'Update Payments',
    'Mengelola status pembayaran',
    FALSE
),
(
    'order.payment.refund',
    'order',
    'Process Refunds',
    'Memproses pengembalian dana pembayaran',
    FALSE
)
ON CONFLICT (code) DO NOTHING;


-- =========================================
-- 7. ENABLE RLS
-- =========================================

ALTER TABLE public.order_payments
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_refunds
ENABLE ROW LEVEL SECURITY;



-- =========================================
-- 8. PAYMENT RLS POLICIES
-- =========================================

CREATE POLICY "Users can view order payments"
ON public.order_payments
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.payment.view'
    )
);

CREATE POLICY "Users can create pending order payments"
ON public.order_payments
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.payment.create'
    )
    AND payment_status = 'pending'
    AND paid_at IS NULL
    AND (
        created_by IS NULL
        OR created_by = (SELECT auth.uid())
    )
);


-- =========================================
-- 9. REFUND RLS POLICIES
-- =========================================

CREATE POLICY "Users can view order refunds"
ON public.order_refunds
FOR SELECT
TO authenticated
USING (
    private.has_restaurant_permission(
        restaurant_id,
        'order.payment.view'
    )
);

CREATE POLICY "Users can create pending order refunds"
ON public.order_refunds
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_restaurant_permission(
        restaurant_id,
        'order.payment.refund'
    )
    AND refund_status = 'pending'
    AND completed_at IS NULL
    AND (
        requested_by IS NULL
        OR requested_by = (SELECT auth.uid())
    )
);
