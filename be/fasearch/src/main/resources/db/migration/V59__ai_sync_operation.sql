-- V59: Track AI sync operation (UPSERT vs DELETE) in product_ai_sync outbox and allow orphan DELETE jobs.
ALTER TABLE product_ai_sync
    ADD COLUMN IF NOT EXISTS operation VARCHAR(20) NOT NULL DEFAULT 'UPSERT';

ALTER TABLE product_ai_sync
    DROP CONSTRAINT IF EXISTS product_ai_sync_ma_sp_fkey;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_product_ai_sync_operation'
    ) THEN
        ALTER TABLE product_ai_sync
            ADD CONSTRAINT ck_product_ai_sync_operation
            CHECK (operation IN ('UPSERT', 'DELETE'));
    END IF;
END $$;

UPDATE product_ai_sync s
SET operation = 'DELETE'
FROM san_pham p
WHERE p.ma_sp = s.ma_sp
  AND (
      p.da_xoa = true
      OR p.publication_status <> 'PUBLISHED'
      OR (
          EXISTS (SELECT 1 FROM bien_the_sp v2 WHERE v2.ma_sp = p.ma_sp)
          AND NOT EXISTS (SELECT 1 FROM bien_the_sp v WHERE v.ma_sp = p.ma_sp AND v.da_xoa = false)
      )
  );

CREATE INDEX IF NOT EXISTS idx_product_ai_sync_pending
    ON product_ai_sync (lan_cap_nhat_cuoi ASC)
    WHERE trang_thai = 'PENDING';
