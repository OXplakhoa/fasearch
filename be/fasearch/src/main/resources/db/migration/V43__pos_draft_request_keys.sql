ALTER TABLE don_hang
    ADD COLUMN pos_draft_request_key VARCHAR(36),
    ADD COLUMN pos_draft_request_hash VARCHAR(64);

CREATE UNIQUE INDEX uq_don_hang_pos_draft_request_key
    ON don_hang (pos_draft_request_key) WHERE pos_draft_request_key IS NOT NULL;

CREATE INDEX idx_don_hang_open_pos_drafts
    ON don_hang (ngay_dat DESC, ma_don_hang DESC)
    WHERE da_xoa = FALSE AND trang_thai = 'DRAFT' AND ma_don LIKE 'POS-%';
