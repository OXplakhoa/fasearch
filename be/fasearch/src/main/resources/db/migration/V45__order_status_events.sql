CREATE TABLE IF NOT EXISTS don_hang_su_kien (
    ma_su_kien BIGSERIAL PRIMARY KEY,
    ma_don_hang BIGINT NOT NULL REFERENCES don_hang(ma_don_hang) ON DELETE CASCADE,
    trang_thai VARCHAR(20) NOT NULL,
    thoi_gian TIMESTAMP NOT NULL DEFAULT NOW(),
    nguoi_thuc_hien VARCHAR(100),
    ghi_chu VARCHAR(1000)
);

CREATE INDEX IF NOT EXISTS idx_don_hang_su_kien_don
    ON don_hang_su_kien (ma_don_hang, thoi_gian, ma_su_kien);
