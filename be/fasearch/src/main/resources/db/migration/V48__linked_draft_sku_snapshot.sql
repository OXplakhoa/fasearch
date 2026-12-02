-- NULL marks linked drafts created before snapshot tracking. Their omissions never hide SKUs.
ALTER TABLE product_draft ADD COLUMN variant_snapshot JSONB;
ALTER TABLE product_draft_variant ADD COLUMN snapshot_sku_id BIGINT;
CREATE INDEX idx_ct_don_hang_sku ON ct_don_hang (ma_sku);

-- Checkout can load a SKU before publication hides it. Lock the SKU when adding
-- an order line so the order and the publish history check have a definite order.
CREATE FUNCTION require_active_sku_for_order_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM bien_the_sp WHERE ma_sku = NEW.ma_sku AND da_xoa = false FOR SHARE) THEN
        RAISE EXCEPTION 'SKU % is no longer active', NEW.ma_sku
            USING ERRCODE = '23514', CONSTRAINT = 'order_line_requires_active_sku';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER order_line_requires_active_sku
    BEFORE INSERT OR UPDATE OF ma_sku ON ct_don_hang
    FOR EACH ROW EXECUTE FUNCTION require_active_sku_for_order_line();
