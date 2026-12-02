-- Retain item identities for order history and quota restoration.
ALTER TABLE sale_campaign ADD COLUMN archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sale_campaign_item ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'RETIRED'));
ALTER TABLE ct_don_hang DROP CONSTRAINT ct_don_hang_sale_item_id_fkey;
ALTER TABLE ct_don_hang ADD CONSTRAINT ct_don_hang_sale_item_id_fkey
    FOREIGN KEY (sale_item_id) REFERENCES sale_campaign_item(id) ON DELETE RESTRICT;
