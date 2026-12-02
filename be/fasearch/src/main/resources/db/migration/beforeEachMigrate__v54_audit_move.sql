-- Keep the applied V54 checksum. Flyway runs these callbacks in the migration transaction.
DO $$
BEGIN
    IF to_regclass('public.system_backup') IS NOT NULL
        AND to_regnamespace('fasearch_system') IS NULL THEN
        IF EXISTS (SELECT FROM public.activity_log WHERE object_type = 'SYSTEM_BACKUP') THEN
            ALTER TABLE public.activity_log DISABLE TRIGGER activity_log_immutable;
            PERFORM set_config('fasearch.v54_audit_move', 'on', true);
        END IF;
    END IF;
END $$;
