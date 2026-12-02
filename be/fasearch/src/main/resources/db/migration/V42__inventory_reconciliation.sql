ALTER TABLE ton_kho ADD COLUMN balance_version BIGINT NOT NULL DEFAULT 1;

CREATE FUNCTION advance_inventory_balance_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW.so_luong_vat_ly, NEW.so_luong_tam_giu, NEW.so_luong_kha_dung, NEW.da_xoa)
        IS DISTINCT FROM (OLD.so_luong_vat_ly, OLD.so_luong_tam_giu, OLD.so_luong_kha_dung, OLD.da_xoa) THEN
        NEW.balance_version := OLD.balance_version + 1;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER inventory_balance_version BEFORE UPDATE ON ton_kho
    FOR EACH ROW EXECUTE FUNCTION advance_inventory_balance_version();

ALTER TABLE phieu_kiem_ke
    ADD COLUMN version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN decided_at TIMESTAMP,
    ADD COLUMN decision_reason VARCHAR(1000);

ALTER TABLE ct_phieu_kiem_ke ADD COLUMN balance_version BIGINT;

ALTER TABLE phieu_nhap_kho ADD COLUMN reverses_export_id BIGINT UNIQUE REFERENCES phieu_xuat_kho;
ALTER TABLE phieu_xuat_kho ADD COLUMN reverses_import_id BIGINT UNIQUE REFERENCES phieu_nhap_kho;

CREATE TRIGGER activity_import_reversal AFTER INSERT ON phieu_nhap_kho
    FOR EACH ROW WHEN (NEW.reverses_export_id IS NOT NULL)
    EXECUTE FUNCTION capture_activity('IMPORT_RECEIPT','ma_phieu_nhap','ma_phieu','reverses_export_id');
CREATE TRIGGER activity_export_reversal AFTER INSERT ON phieu_xuat_kho
    FOR EACH ROW WHEN (NEW.reverses_import_id IS NOT NULL)
    EXECUTE FUNCTION capture_activity('EXPORT_RECEIPT','ma_phieu_xuat','ma_phieu','reverses_import_id');
