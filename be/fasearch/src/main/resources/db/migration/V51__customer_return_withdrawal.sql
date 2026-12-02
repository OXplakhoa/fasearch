ALTER TABLE order_return ADD COLUMN cancelled_by VARCHAR(8);

UPDATE order_return SET cancelled_by = 'STAFF'
 WHERE status = 'CANCELLED' AND btrim(cancel_reason) <> '';

ALTER TABLE order_return ADD CONSTRAINT ck_return_cancelled_by
 CHECK (cancelled_by IS NULL OR (status = 'CANCELLED' AND cancelled_by IN ('CUSTOMER', 'STAFF')));

CREATE OR REPLACE FUNCTION notification_capture_return() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
 IF NEW.status = 'CANCELLED' AND NEW.cancelled_by = 'CUSTOMER' THEN
  INSERT INTO notification_signal(event_key,kind,object_id,payload)
  SELECT 'return:'||NEW.id||':CANCELLED','RETURN_STATUS',NEW.id,
   jsonb_build_object('status',NEW.status,'orderCode',ma_don)
  FROM don_hang WHERE ma_don_hang=NEW.order_id
  ON CONFLICT DO NOTHING;
 ELSIF NEW.status IN ('PENDING','APPROVED','REJECTED','REFUNDED') THEN
  INSERT INTO notification_signal(event_key,kind,object_id,payload)
  VALUES('return:'||NEW.id||':'||NEW.status,'RETURN_STATUS',NEW.id,
   notification_order_snapshot(NEW.order_id)||jsonb_build_object('status',NEW.status,'returnId',NEW.id,
    'rejectionReason',NEW.rejection_reason,'refundAmount',NEW.refund_amount)) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
