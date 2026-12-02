CREATE SCHEMA fasearch_system;

ALTER TABLE system_backup DROP CONSTRAINT system_backup_created_by_account_id_fkey;
ALTER TABLE system_backup SET SCHEMA fasearch_system;
ALTER TABLE fasearch_system.system_backup
    ADD COLUMN archive_sha256 VARCHAR(64),
    ADD COLUMN schema_sha256 VARCHAR(64),
    ADD COLUMN payment_snapshot TEXT,
    ADD COLUMN request_key UUID UNIQUE;

UPDATE fasearch_system.system_backup
SET status = 'FAILED', completed_at = clock_timestamp(), error_summary = 'BACKUP_INTERRUPTED'
WHERE status = 'RUNNING';

CREATE TABLE fasearch_system.backup_audit (LIKE public.activity_log INCLUDING ALL);
ALTER TABLE fasearch_system.backup_audit ALTER COLUMN id DROP DEFAULT;
CREATE SEQUENCE fasearch_system.backup_audit_id_seq START WITH 1000000000000
    OWNED BY fasearch_system.backup_audit.id;
ALTER TABLE fasearch_system.backup_audit ALTER COLUMN id
    SET DEFAULT nextval('fasearch_system.backup_audit_id_seq');
INSERT INTO fasearch_system.backup_audit
SELECT * FROM public.activity_log WHERE object_type = 'SYSTEM_BACKUP';
DELETE FROM public.activity_log WHERE object_type = 'SYSTEM_BACKUP';

CREATE TABLE fasearch_system.restore_operation (
    id UUID PRIMARY KEY,
    status_json TEXT NOT NULL
);
