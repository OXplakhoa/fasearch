ALTER TABLE hang_thanh_vien
    ADD COLUMN discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
    ADD COLUMN free_shipping_threshold NUMERIC(19, 2) CHECK (free_shipping_threshold >= 0);

UPDATE hang_thanh_vien AS tier
SET discount_percent = seed.percent,
    free_shipping_threshold = seed.shipping_threshold,
    nguong_doanh_so = COALESCE(tier.nguong_doanh_so, CASE WHEN NOT EXISTS (
        SELECT 1 FROM hang_thanh_vien AS existing
        WHERE NOT existing.da_xoa AND existing.nguong_doanh_so = seed.sales_threshold
    ) THEN seed.sales_threshold END)
FROM (VALUES
    ('Thành viên', 0, NULL::NUMERIC, 0),
    ('Đồng', 0, NULL::NUMERIC, 0),
    ('Bạc', 5, 299000, 2000000),
    ('Vàng', 10, 0, 5000000),
    ('Kim Cương', 15, 0, 15000000)
) AS seed(name, percent, shipping_threshold, sales_threshold)
WHERE NOT tier.da_xoa AND tier.ten_hang = seed.name
    AND tier.ma_hang = (SELECT min(t.ma_hang) FROM hang_thanh_vien t WHERE NOT t.da_xoa AND t.ten_hang = seed.name)
    AND (seed.name <> 'Đồng' OR NOT EXISTS (
        SELECT 1 FROM hang_thanh_vien t WHERE NOT t.da_xoa AND t.ten_hang = 'Thành viên'
    ));

ALTER TABLE don_hang
    ADD COLUMN tier_name VARCHAR(100),
    ADD COLUMN tier_discount_percent NUMERIC(5, 2) CHECK (tier_discount_percent BETWEEN 0 AND 100),
    ADD COLUMN tier_discount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tier_discount >= 0),
    ADD COLUMN tier_shipping_discount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tier_shipping_discount >= 0);

ALTER TABLE ct_don_hang
    ADD COLUMN tier_discount_amount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tier_discount_amount >= 0);

ALTER TABLE order_return_line
    ADD COLUMN tier_discount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tier_discount >= 0);

DROP TRIGGER activity_tier ON hang_thanh_vien;
CREATE TRIGGER activity_tier AFTER INSERT OR UPDATE OR DELETE ON hang_thanh_vien
    FOR EACH ROW EXECUTE FUNCTION capture_activity('LOYALTY_TIER','ma_hang','ten_hang',
        'ten_hang,nguong_diem,nguong_doanh_so,phien_ban_doanh_so,da_xoa,discount_percent,free_shipping_threshold','quyen_loi');
