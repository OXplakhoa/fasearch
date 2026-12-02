DROP TRIGGER IF EXISTS activity_import_reversal ON phieu_nhap_kho;
DROP TRIGGER IF EXISTS activity_export_reversal ON phieu_xuat_kho;
DROP TRIGGER IF EXISTS activity_import ON phieu_nhap_kho;
DROP TRIGGER IF EXISTS activity_export ON phieu_xuat_kho;

CREATE TRIGGER activity_import AFTER INSERT OR UPDATE OR DELETE ON phieu_nhap_kho
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'IMPORT_RECEIPT', 'ma_phieu_nhap', 'ma_phieu',
        'ma_phieu,tong_so_luong,tong_tien,trang_thai,da_xoa,reverses_export_id');

CREATE TRIGGER activity_export AFTER INSERT OR UPDATE OR DELETE ON phieu_xuat_kho
    FOR EACH ROW EXECUTE FUNCTION capture_activity(
        'EXPORT_RECEIPT', 'ma_phieu_xuat', 'ma_phieu',
        'ma_phieu,loai_xuat,tong_so_luong,trang_thai,da_xoa,reverses_import_id');
