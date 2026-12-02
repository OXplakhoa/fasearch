-- V57: 6-digit password reset OTP codes (salted HMAC-SHA256 hash only, 10 min TTL, max 5 failed attempts).
CREATE TABLE IF NOT EXISTS password_reset_otp (
    ma_otp BIGSERIAL PRIMARY KEY,
    ma_tk BIGINT NOT NULL REFERENCES tai_khoan(ma_tk),
    email VARCHAR(100) NOT NULL,
    code_salt VARCHAR(64) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    failed_attempts INT NOT NULL DEFAULT 0,
    het_han TIMESTAMP NOT NULL,
    da_dung TIMESTAMP NULL,
    ngay_tao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip_yeu_cau VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS ix_password_reset_otp_account_active
    ON password_reset_otp(ma_tk, ngay_tao DESC)
    WHERE da_dung IS NULL;
