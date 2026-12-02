-- V58: Align partial index order with ORDER BY ma_otp DESC and enforce OTP invariants.
DROP INDEX IF EXISTS ix_password_reset_otp_account_active;

CREATE INDEX IF NOT EXISTS ix_password_reset_otp_account_active
    ON password_reset_otp(ma_tk, ma_otp DESC)
    WHERE da_dung IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_password_reset_otp_failed_attempts'
    ) THEN
        ALTER TABLE password_reset_otp
            ADD CONSTRAINT ck_password_reset_otp_failed_attempts
            CHECK (failed_attempts >= 0 AND failed_attempts <= 5);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_password_reset_otp_expiry'
    ) THEN
        ALTER TABLE password_reset_otp
            ADD CONSTRAINT ck_password_reset_otp_expiry
            CHECK (het_han >= ngay_tao);
    END IF;
END $$;
