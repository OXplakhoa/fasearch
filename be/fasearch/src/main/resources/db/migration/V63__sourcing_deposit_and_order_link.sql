-- =============================================================================
-- V63: LINK SOURCING DEPOSIT PAYMENT ATTEMPTS & GENERATED ORDERS
-- =============================================================================

ALTER TABLE don_hang
    ADD COLUMN IF NOT EXISTS sourcing_request_id BIGINT REFERENCES sourcing_request(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sourcing_quote_id BIGINT REFERENCES sourcing_quote(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS deposit_paid_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS remaining_cod_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS sourcing_item_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS sourcing_item_image VARCHAR(500),
    ADD COLUMN IF NOT EXISTS sourcing_chosen_color VARCHAR(100),
    ADD COLUMN IF NOT EXISTS sourcing_chosen_size VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS uq_don_hang_sourcing_request
    ON don_hang (sourcing_request_id)
    WHERE sourcing_request_id IS NOT NULL AND da_xoa = FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_don_hang_sourcing_quote
    ON don_hang (sourcing_quote_id)
    WHERE sourcing_quote_id IS NOT NULL AND da_xoa = FALSE;

ALTER TABLE payment_attempt
    ALTER COLUMN ma_don_hang DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS payment_purpose VARCHAR(30) NOT NULL DEFAULT 'ORDER',
    ADD COLUMN IF NOT EXISTS sourcing_quote_id BIGINT REFERENCES sourcing_quote(id) ON DELETE SET NULL;

ALTER TABLE payment_attempt
    DROP CONSTRAINT IF EXISTS ck_payment_attempt_purpose,
    ADD CONSTRAINT ck_payment_attempt_purpose
        CHECK (payment_purpose IN ('ORDER', 'SOURCING_DEPOSIT')),
    DROP CONSTRAINT IF EXISTS ck_payment_attempt_target,
    ADD CONSTRAINT ck_payment_attempt_target
        CHECK (
            (payment_purpose = 'ORDER' AND ma_don_hang IS NOT NULL)
            OR (payment_purpose = 'SOURCING_DEPOSIT' AND sourcing_quote_id IS NOT NULL)
        );

CREATE INDEX IF NOT EXISTS idx_payment_attempt_sourcing_quote
    ON payment_attempt (sourcing_quote_id)
    WHERE sourcing_quote_id IS NOT NULL;
