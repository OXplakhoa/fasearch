ALTER TABLE product_draft
    ADD COLUMN created_product_id BIGINT UNIQUE REFERENCES san_pham (ma_sp),
    ADD COLUMN opening_stock_receipt_id BIGINT UNIQUE REFERENCES phieu_nhap_kho (ma_phieu_nhap),
    ADD CONSTRAINT draft_opening_stock_requires_product
        CHECK (opening_stock_receipt_id IS NULL OR created_product_id IS NOT NULL);
