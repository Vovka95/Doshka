-- Rehearse a transition from a synthetic shared administrator login.
BEGIN;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_catalog.pg_database
        WHERE datname = current_database()
          AND pg_catalog.shobj_description(oid, 'pg_database') = 'Doshka disposable PostgreSQL role fixture'
    ) OR NOT EXISTS (
        SELECT FROM public."user"
        WHERE email ~ '^fixture-user-[a-f0-9-]{36}@example\.invalid$' AND "isEmailConfirmed"
    ) OR (SELECT count(*) FROM public.migrations) <> 1 THEN
        RAISE EXCEPTION 'Expected a migrated disposable PostgreSQL fixture populated by the Runtime check';
    END IF;
END;
$$;

CREATE TEMP VIEW transition_rows AS
    SELECT 'user' AS source, to_jsonb(u) AS row FROM public."user" u
    UNION ALL SELECT 'user_token', to_jsonb(t) FROM public.user_token t
    UNION ALL SELECT 'auth_session', to_jsonb(s) FROM public.auth_session s
    UNION ALL SELECT 'migrations', to_jsonb(m) FROM public.migrations m;
CREATE TEMP TABLE transition_before ON COMMIT DROP AS SELECT * FROM transition_rows;

ALTER TABLE public."user" OWNER TO fixture_admin;
ALTER TABLE public.user_token OWNER TO fixture_admin;
ALTER TABLE public.auth_session OWNER TO fixture_admin;
ALTER TABLE public.migrations OWNER TO fixture_admin;
ALTER TYPE public.user_token_type_enum OWNER TO fixture_admin;
REVOKE ALL ON public."user", public.user_token, public.auth_session FROM fixture_runtime;

ALTER TABLE public."user" OWNER TO fixture_migration;
ALTER TABLE public.user_token OWNER TO fixture_migration;
ALTER TABLE public.auth_session OWNER TO fixture_migration;
ALTER TABLE public.migrations OWNER TO fixture_migration;
ALTER TYPE public.user_token_type_enum OWNER TO fixture_migration;
\ir runtime-grants.sql

DO $$
BEGIN
    IF EXISTS (SELECT * FROM transition_before EXCEPT ALL SELECT * FROM transition_rows)
        OR EXISTS (SELECT * FROM transition_rows EXCEPT ALL SELECT * FROM transition_before)
        OR (SELECT count(*) FROM pg_catalog.pg_tables
            WHERE schemaname = 'public'
              AND tablename IN ('user', 'user_token', 'auth_session', 'migrations')
              AND tableowner = 'fixture_migration') <> 4 THEN
        RAISE EXCEPTION 'Fixture transition changed data, history, or expected ownership';
    END IF;
END;
$$;
COMMIT;
