-- Audit coverage for sale campaigns, product drafts, AI sync outcomes and English category names.
-- Same field allowlists as V33: free-form text is recorded only as a changed fact.
DROP TRIGGER IF EXISTS activity_category ON danh_muc;
CREATE TRIGGER activity_category AFTER INSERT OR UPDATE OR DELETE ON danh_muc FOR EACH ROW
    EXECUTE FUNCTION capture_activity('CATEGORY','ma_danh_muc','ten_danh_muc','ten_danh_muc,ten_danh_muc_en,da_xoa');

CREATE TRIGGER activity_sale_campaign AFTER INSERT OR UPDATE OR DELETE ON sale_campaign FOR EACH ROW
    EXECUTE FUNCTION capture_activity('SALE_CAMPAIGN','id','name_vi','name_vi,name_en,starts_at,ends_at,active','description_vi,description_en');
CREATE TRIGGER activity_sale_item AFTER INSERT OR UPDATE OR DELETE ON sale_campaign_item FOR EACH ROW
    EXECUTE FUNCTION capture_activity('SALE_ITEM','campaign_id','product_id','product_id,sale_price,percent_off,quota');
CREATE TRIGGER activity_product_draft AFTER INSERT OR UPDATE OR DELETE ON product_draft FOR EACH ROW
    EXECUTE FUNCTION capture_activity('PRODUCT_DRAFT','ma_ban_nhap','ten_sp','ma_sp,ten_sp,ma_danh_muc,gia_ban,trang_thai_ban_nhap,phien_ban','mo_ta,hinh_anh_sp,nguon_url');
CREATE TRIGGER activity_ai_sync AFTER INSERT OR UPDATE OR DELETE ON product_ai_sync FOR EACH ROW
    EXECUTE FUNCTION capture_activity('AI_SYNC','ma_sp','ma_sp','phien_ban,trang_thai,so_lan_thu');
