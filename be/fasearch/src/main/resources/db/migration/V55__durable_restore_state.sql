CREATE FUNCTION fasearch_system.backup_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'backup audit is append-only';
END $$;

CREATE TRIGGER backup_audit_immutable
BEFORE UPDATE OR DELETE OR TRUNCATE ON fasearch_system.backup_audit
FOR EACH STATEMENT EXECUTE FUNCTION fasearch_system.backup_audit_immutable();

ALTER TABLE fasearch_system.restore_operation
    ADD COLUMN request_key_hash VARCHAR(64) UNIQUE,
    ADD COLUMN actor_id BIGINT,
    ADD COLUMN target_backup_id BIGINT;

CREATE TABLE fasearch_system.restore_commit_receipt (
    operation_id UUID PRIMARY KEY REFERENCES fasearch_system.restore_operation(id),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE fasearch_system.restore_control (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    store_id UUID NOT NULL,
    session_epoch UUID,
    operation_id UUID
);

ALTER TABLE fasearch_system.system_backup ADD COLUMN profile_snapshot TEXT;

CREATE TABLE fasearch_system.refund_intent (
    request_key UUID PRIMARY KEY,
    order_id BIGINT NOT NULL,
    amount NUMERIC NOT NULL CHECK (amount > 0),
    completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX refund_intent_one_open_per_order
    ON fasearch_system.refund_intent (order_id) WHERE completed_at IS NULL;
