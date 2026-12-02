ALTER TABLE khuyen_mai
    ADD COLUMN minimum_subtotal NUMERIC(15,2) CHECK (minimum_subtotal > 0),
    ADD COLUMN maximum_discount NUMERIC(15,2) CHECK (maximum_discount IS NULL OR maximum_discount > 0),
    ADD COLUMN customer_use_limit INTEGER CHECK (customer_use_limit > 0),
    ADD COLUMN exclude_sale_items BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT ck_khuyen_mai_free_ship_no_cap CHECK (maximum_discount IS NULL OR loai_giam <> 'FREE_SHIP');

ALTER TABLE ma_giam_gia
    ADD COLUMN status_reason VARCHAR(20) CHECK (status_reason IN ('ISSUED_IN_ERROR', 'MISUSE', 'POLICY_CHANGE', 'RESOLVED')),
    ADD COLUMN status_revision BIGINT NOT NULL DEFAULT 0 CHECK (status_revision >= 0);

CREATE INDEX ix_voucher_campaign_active ON ma_giam_gia (ma_km, ma_voucher) WHERE NOT da_xoa;

DROP TRIGGER activity_promotion ON khuyen_mai;
CREATE TRIGGER activity_promotion AFTER INSERT OR UPDATE OR DELETE ON khuyen_mai
    FOR EACH ROW EXECUTE FUNCTION capture_activity('PROMOTION','ma_km','ten_ctkm',
    'ten_ctkm,loai_giam,gia_tri_giam,ngay_bat_dau,ngay_ket_thuc,trang_thai,phien_ban,da_xoa,minimum_subtotal,maximum_discount,customer_use_limit,exclude_sale_items','dieu_kien_ap_dung');

DROP TRIGGER activity_voucher ON ma_giam_gia;
CREATE TRIGGER activity_voucher AFTER INSERT OR UPDATE OR DELETE ON ma_giam_gia
    FOR EACH ROW EXECUTE FUNCTION capture_activity('VOUCHER','ma_voucher','ma_code',
    'ma_km,ma_code,so_luong_phat_hanh,da_su_dung,so_luong_giu_cho,trang_thai,da_xoa,status_reason,status_revision');
