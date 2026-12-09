-- =============================================================================
-- V67: SOURCING REQUESTS, THREAD MESSAGES, LOOKALIKES, QUOTES & APP SETTINGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS app_setting (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value VARCHAR(500) NOT NULL,
    updated_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_setting (setting_key, setting_value)
VALUES ('sourcing.deposit_percent', '50')
ON CONFLICT (setting_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS sourcing_request (
    id BIGSERIAL PRIMARY KEY,
    request_code VARCHAR(50) NOT NULL UNIQUE,
    customer_id BIGINT NOT NULL REFERENCES khach_hang(ma_kh),
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'QUOTED', 'ACCEPTED', 'ORDERED', 'CLOSED', 'EXPIRED')),
    description TEXT NOT NULL,
    size_wish VARCHAR(100),
    color_wish VARCHAR(100),
    budget_vnd NUMERIC(15, 2) CHECK (budget_vnd IS NULL OR budget_vnd > 0),
    contact_email VARCHAR(150),
    contact_phone VARCHAR(30),
    source_product_id BIGINT REFERENCES san_pham(ma_sp) ON DELETE SET NULL,
    closed_by_role VARCHAR(20) CHECK (closed_by_role IS NULL OR closed_by_role IN ('CUSTOMER', 'STAFF')),
    closed_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    close_reason TEXT,
    closed_at TIMESTAMPTZ,
    ordered_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    ordered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sourcing_request_customer
    ON sourcing_request (customer_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_sourcing_request_status
    ON sourcing_request (status, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS sourcing_request_photo (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES sourcing_request(id) ON DELETE CASCADE,
    image_url VARCHAR(500) NOT NULL,
    cropped_image_url VARCHAR(500),
    crop_x DOUBLE PRECISION,
    crop_y DOUBLE PRECISION,
    crop_width DOUBLE PRECISION,
    crop_height DOUBLE PRECISION,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sourcing_request_photo_req
    ON sourcing_request_photo (request_id, sort_order, id);

CREATE TABLE IF NOT EXISTS sourcing_lookalike (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES sourcing_request(id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES san_pham(ma_sp) ON DELETE CASCADE,
    score DOUBLE PRECISION NOT NULL DEFAULT 0,
    rank_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sourcing_lookalike UNIQUE (request_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_sourcing_lookalike_req
    ON sourcing_lookalike (request_id, rank_order, id);

CREATE TABLE IF NOT EXISTS sourcing_message (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES sourcing_request(id) ON DELETE CASCADE,
    sender_role VARCHAR(20) NOT NULL CHECK (sender_role IN ('CUSTOMER', 'STAFF')),
    sender_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    sender_name VARCHAR(150),
    body TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sourcing_message_req
    ON sourcing_message (request_id, created_at ASC, id ASC);

CREATE TABLE IF NOT EXISTS sourcing_message_photo (
    id BIGSERIAL PRIMARY KEY,
    message_id BIGINT NOT NULL REFERENCES sourcing_message(id) ON DELETE CASCADE,
    image_url VARCHAR(500) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sourcing_message_photo_msg
    ON sourcing_message_photo (message_id, sort_order, id);

CREATE TABLE IF NOT EXISTS sourcing_email_throttle (
    request_id BIGINT NOT NULL REFERENCES sourcing_request(id) ON DELETE CASCADE,
    recipient_email VARCHAR(255) NOT NULL,
    last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (request_id, recipient_email)
);

CREATE TABLE IF NOT EXISTS sourcing_quote (
    id BIGSERIAL PRIMARY KEY,
    request_id BIGINT NOT NULL REFERENCES sourcing_request(id) ON DELETE CASCADE,
    version_no INTEGER NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'SUPERSEDED')),
    price_vnd NUMERIC(15, 2) NOT NULL CHECK (price_vnd > 0),
    lead_time_days INTEGER NOT NULL CHECK (lead_time_days >= 1),
    validity_days INTEGER NOT NULL DEFAULT 3 CHECK (validity_days >= 1),
    chosen_size VARCHAR(100),
    chosen_color VARCHAR(100),
    note TEXT,
    deposit_percent INTEGER NOT NULL DEFAULT 50 CHECK (deposit_percent BETWEEN 1 AND 100),
    deposit_amount_vnd NUMERIC(15, 2) NOT NULL CHECK (deposit_amount_vnd > 0),
    drafted_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    approved_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    decline_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sourcing_quote_version UNIQUE (request_id, version_no)
);

CREATE INDEX IF NOT EXISTS idx_sourcing_quote_req
    ON sourcing_quote (request_id, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sourcing_quote_active_sent
    ON sourcing_quote (request_id) WHERE status = 'SENT';

CREATE TABLE IF NOT EXISTS sourcing_quote_photo (
    id BIGSERIAL PRIMARY KEY,
    quote_id BIGINT NOT NULL REFERENCES sourcing_quote(id) ON DELETE CASCADE,
    image_url VARCHAR(500) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sourcing_quote_photo_quote
    ON sourcing_quote_photo (quote_id, sort_order, id);

DROP TRIGGER IF EXISTS activity_sourcing_request ON sourcing_request;
CREATE TRIGGER activity_sourcing_request
    AFTER INSERT OR UPDATE OR DELETE ON sourcing_request
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'SOURCING_REQUEST', 'id', 'request_code', 'request_code,status,closed_by_role');

DROP TRIGGER IF EXISTS activity_sourcing_quote ON sourcing_quote;
CREATE TRIGGER activity_sourcing_quote
    AFTER INSERT OR UPDATE OR DELETE ON sourcing_quote
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'SOURCING_QUOTE', 'id', 'id', 'request_id,version_no,status,price_vnd,lead_time_days,deposit_percent,deposit_amount_vnd');

DROP TRIGGER IF EXISTS activity_app_setting ON app_setting;
CREATE TRIGGER activity_app_setting
    AFTER INSERT OR UPDATE OR DELETE ON app_setting
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'APP_SETTING', 'setting_key', 'setting_key', 'setting_key,setting_value');
