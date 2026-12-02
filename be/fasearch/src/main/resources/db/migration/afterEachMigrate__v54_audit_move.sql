DO $$
BEGIN
    IF current_setting('fasearch.v54_audit_move', true) = 'on' THEN
        IF to_regnamespace('fasearch_system') IS NULL THEN
            RAISE EXCEPTION 'Expected V54 restore control migration';
        END IF;
        ALTER TABLE public.activity_log ENABLE TRIGGER activity_log_immutable;
        PERFORM set_config('fasearch.v54_audit_move', 'off', true);
    END IF;
END $$;
