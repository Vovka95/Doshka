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

CREATE TEMP VIEW transition_constraints AS
    WITH reviewed_tables AS (
        SELECT unnest(ARRAY[
            'public."user"'::regclass,
            'public.user_token'::regclass,
            'public.auth_session'::regclass,
            'public.migrations'::regclass
        ]) AS relation
    )
    SELECT conrelid AS relation, 'constraint' AS kind, conname AS name,
           jsonb_build_array(pg_get_constraintdef(oid), convalidated) AS definition
    FROM pg_catalog.pg_constraint
    WHERE conrelid IN (SELECT relation FROM reviewed_tables)
    UNION ALL
    SELECT attrelid, 'column', attname, to_jsonb(attnotnull)
    FROM pg_catalog.pg_attribute
    WHERE attrelid IN (SELECT relation FROM reviewed_tables)
      AND attnum > 0 AND NOT attisdropped
    UNION ALL
    SELECT indrelid, 'index', relname,
           jsonb_build_array(pg_get_indexdef(indexrelid), indisvalid)
    FROM pg_catalog.pg_index
    JOIN pg_catalog.pg_class ON oid = indexrelid
    WHERE indrelid IN (SELECT relation FROM reviewed_tables);
CREATE TEMP TABLE transition_constraints_before ON COMMIT DROP AS
    SELECT * FROM transition_constraints;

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
        OR EXISTS (SELECT * FROM transition_rows EXCEPT ALL SELECT * FROM transition_before) THEN
        RAISE EXCEPTION 'Fixture transition changed application rows or migration history';
    END IF;
    IF EXISTS (SELECT * FROM transition_constraints_before EXCEPT ALL SELECT * FROM transition_constraints)
        OR EXISTS (SELECT * FROM transition_constraints EXCEPT ALL SELECT * FROM transition_constraints_before) THEN
        RAISE EXCEPTION 'Fixture transition changed constraints, column nullability, or indexes';
    END IF;
    IF (SELECT count(*) FROM pg_catalog.pg_tables
        WHERE schemaname = 'public'
          AND tablename IN ('user', 'user_token', 'auth_session', 'migrations')
          AND tableowner = 'fixture_migration') <> 4
        OR NOT EXISTS (
            SELECT FROM pg_catalog.pg_type
            WHERE oid = to_regtype('public.user_token_type_enum')
              AND typtype = 'e' AND pg_get_userbyid(typowner) = 'fixture_migration'
        )
        OR NOT EXISTS (
            SELECT FROM pg_catalog.pg_class
            WHERE oid = to_regclass(pg_get_serial_sequence('public.migrations', 'id'))
              AND relkind = 'S' AND pg_get_userbyid(relowner) = 'fixture_migration'
        ) THEN
        RAISE EXCEPTION 'Fixture transition did not restore Migration ownership of tables, enum and history sequence';
    END IF;
END;
$$;
COMMIT;
