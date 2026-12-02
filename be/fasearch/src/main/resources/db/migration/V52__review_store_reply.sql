-- V52: one public store reply per review (additive). reply_by is internal and never serialised.
ALTER TABLE product_review ADD COLUMN reply_body VARCHAR(1000);
ALTER TABLE product_review ADD COLUMN replied_at TIMESTAMP;
ALTER TABLE product_review ADD COLUMN replied_by BIGINT REFERENCES tai_khoan(ma_tk);

ALTER TABLE product_review ADD CONSTRAINT ck_product_review_reply
 CHECK ((reply_body IS NULL AND replied_at IS NULL AND replied_by IS NULL)
     OR (reply_body IS NOT NULL AND btrim(reply_body) <> '' AND replied_at IS NOT NULL AND replied_by IS NOT NULL));

-- Moderation audit: visibility and reply changes only; free text (title, reason, reply) is never copied into the log.
CREATE TRIGGER activity_review AFTER UPDATE ON product_review FOR EACH ROW
 EXECUTE FUNCTION capture_activity('REVIEW','review_id','review_id','hidden','hidden_reason,reply_body');

-- Customer is notified once, when the first reply is posted (edits do not re-send).
CREATE FUNCTION notification_capture_review_reply() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.reply_body IS NULL OR NEW.da_xoa OR NEW.hidden OR OLD.reply_body IS NOT NULL THEN RETURN NEW; END IF;
 INSERT INTO notification_signal(event_key,kind,object_id,payload)
 VALUES('review-reply:'||NEW.review_id,'REVIEW_REPLY',NEW.review_id,
  jsonb_build_object('accountId',NEW.account_id,'productId',NEW.product_id,
   'productName',(SELECT ten_sp FROM san_pham WHERE ma_sp=NEW.product_id)))
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER notification_review_reply AFTER UPDATE ON product_review FOR EACH ROW
 EXECUTE FUNCTION notification_capture_review_reply();
