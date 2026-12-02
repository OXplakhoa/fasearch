ALTER TABLE tai_khoan
    ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE tai_khoan
SET is_demo = TRUE
WHERE ten_dang_nhap IN ('demo_customer', 'demo_manager');
