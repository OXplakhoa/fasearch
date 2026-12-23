-- =============================================================================
-- V69: SOURCING REVIEW HARDENING (draft revision for approve, deposit refunds)
-- =============================================================================

ALTER TABLE sourcing_quote
    ADD COLUMN IF NOT EXISTS draft_revision INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS sourcing_deposit_refund (
    id BIGSERIAL PRIMARY KEY,
    attempt_id BIGINT NOT NULL UNIQUE REFERENCES payment_attempt(ma_payment_attempt),
    quote_id BIGINT REFERENCES sourcing_quote(id) ON DELETE SET NULL,
    request_id BIGINT REFERENCES sourcing_request(id) ON DELETE SET NULL,
    amount_vnd NUMERIC(15, 2) NOT NULL CHECK (amount_vnd > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'REFUNDED')),
    provider_refund_id VARCHAR(255),
    reason TEXT,
    requested_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    refunded_at TIMESTAMPTZ
);

DROP TRIGGER IF EXISTS activity_sourcing_deposit_refund ON sourcing_deposit_refund;
CREATE TRIGGER activity_sourcing_deposit_refund
    AFTER INSERT OR UPDATE OR DELETE ON sourcing_deposit_refund
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'SOURCING_DEPOSIT_REFUND', 'id', 'attempt_id', 'attempt_id,request_id,amount_vnd,status,provider_refund_id');
