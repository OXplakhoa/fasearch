-- Sale configuration audit: the V46 triggers do not record slug, archive/retire transitions or item status.
DROP TRIGGER IF EXISTS activity_sale_campaign ON sale_campaign;
CREATE TRIGGER activity_sale_campaign AFTER INSERT OR UPDATE OR DELETE ON sale_campaign FOR EACH ROW
    EXECUTE FUNCTION capture_activity('SALE_CAMPAIGN','id','name_vi','slug,name_vi,name_en,starts_at,ends_at,active,archived','description_vi,description_en');
DROP TRIGGER IF EXISTS activity_sale_item ON sale_campaign_item;
CREATE TRIGGER activity_sale_item AFTER INSERT OR UPDATE OR DELETE ON sale_campaign_item FOR EACH ROW
    EXECUTE FUNCTION capture_activity('SALE_ITEM','campaign_id','product_id','product_id,sale_price,percent_off,quota,status');
