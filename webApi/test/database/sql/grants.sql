BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_catalog.pg_database
        WHERE datname = current_database()
          AND pg_catalog.shobj_description(oid, 'pg_database') = 'Doshka disposable PostgreSQL role fixture'
    ) OR (
        SELECT count(*) FROM pg_catalog.pg_tables
        WHERE schemaname = 'public'
          AND tablename IN ('user', 'user_token', 'auth_session')
          AND tableowner = 'fixture_migration'
    ) <> 3 THEN
        RAISE EXCEPTION 'Expected a migrated disposable PostgreSQL fixture with Migration-owned tables';
    END IF;
END;
$$;

\ir runtime-grants.sql
COMMIT;
