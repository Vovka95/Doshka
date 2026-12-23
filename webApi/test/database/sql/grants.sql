BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_catalog.pg_database
        WHERE datname = current_database()
          AND pg_catalog.shobj_description(oid, 'pg_database') = 'DSH-39 disposable role fixture'
    ) OR (
        SELECT count(*) FROM pg_catalog.pg_tables
        WHERE schemaname = 'public'
          AND tablename IN ('user', 'user_token', 'auth_session')
          AND tableowner = 'dsh39_migration'
    ) <> 3 THEN
        RAISE EXCEPTION 'Expected a migrated DSH-39 fixture with Migration-owned tables';
    END IF;
END;
$$;

GRANT SELECT, INSERT, UPDATE ON TABLE public."user", public.user_token, public.auth_session
    TO dsh39_runtime;
GRANT DELETE ON TABLE public.user_token, public.auth_session TO dsh39_runtime;
COMMIT;
