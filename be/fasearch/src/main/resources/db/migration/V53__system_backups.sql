CREATE TABLE system_backup (
    id BIGSERIAL PRIMARY KEY,
    file_name VARCHAR(255) NOT NULL UNIQUE,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('MANUAL', 'AUTO', 'PRE_RESTORE')),
    status VARCHAR(20) NOT NULL CHECK (status IN ('RUNNING', 'COMPLETED', 'FAILED')),
    created_by_account_id BIGINT REFERENCES tai_khoan(ma_tk) ON DELETE SET NULL,
    created_by_username VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    completed_at TIMESTAMPTZ,
    error_summary VARCHAR(255)
);

CREATE INDEX idx_system_backup_created_at ON system_backup(created_at DESC, id DESC);
CREATE INDEX idx_system_backup_kind_status ON system_backup(kind, status, created_at DESC);
