-- V61: Back-in-stock alerts per variant (logged-in 1-click & guest double opt-in).
CREATE TABLE IF NOT EXISTS back_in_stock_alert (
    id BIGSERIAL PRIMARY KEY,
    sku_id BIGINT NOT NULL REFERENCES bien_the_sp(ma_sku),
    product_id BIGINT NOT NULL REFERENCES san_pham(ma_sp),
    account_id BIGINT NULL REFERENCES tai_khoan(ma_tk),
    email VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('PENDING_CONFIRM', 'ACTIVE', 'NOTIFIED', 'CANCELLED', 'EXPIRED')),
    confirm_token_hash VARCHAR(64) NULL,
    confirm_sent_at TIMESTAMPTZ NULL,
    unsubscribe_token VARCHAR(64) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at TIMESTAMPTZ NULL,
    notified_at TIMESTAMPTZ NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

-- At most one open (PENDING_CONFIRM or ACTIVE) alert per (sku_id, lowercase email).
CREATE UNIQUE INDEX IF NOT EXISTS uq_back_in_stock_open_sku_email
    ON back_in_stock_alert (sku_id, lower(email))
    WHERE status IN ('PENDING_CONFIRM', 'ACTIVE');

CREATE INDEX IF NOT EXISTS ix_back_in_stock_active_sku
    ON back_in_stock_alert (sku_id, id)
    WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS ix_back_in_stock_account
    ON back_in_stock_alert (account_id, created_at DESC)
    WHERE account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_back_in_stock_confirm_hash
    ON back_in_stock_alert (confirm_token_hash)
    WHERE confirm_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_back_in_stock_expires
    ON back_in_stock_alert (expires_at)
    WHERE status IN ('PENDING_CONFIRM', 'ACTIVE');

-- Extend notification_mail to support guest back-in-stock emails (nullable account_id) and alert link.
ALTER TABLE notification_mail ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE notification_mail ADD COLUMN IF NOT EXISTS recipient_email VARCHAR(255);
ALTER TABLE notification_mail ADD COLUMN IF NOT EXISTS back_in_stock_alert_id BIGINT REFERENCES back_in_stock_alert(id);
