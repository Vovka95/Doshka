-- Inspect history with catalog queries only. TypeORM's history reader can
-- create its table, so it is not used for readiness or migration preview.
SELECT EXISTS (
    SELECT FROM pg_class
    WHERE oid = to_regclass('public.migrations') AND relkind = 'r'
        AND pg_get_userbyid(relowner) = 'doshka_migration'
) AS history
\gset probe_

\if :probe_history
SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'timestamp', timestamp::text) ORDER BY id), '[]'::jsonb) AS history
FROM public.migrations
\gset probe_
\else
\set probe_history 'null'
\endif

WITH runtime AS (SELECT oid FROM pg_roles WHERE rolname = 'doshka_runtime'), required_tables(name, columns) AS (
    VALUES
        ('user', ARRAY['id','firstName','lastName','email','password','isEmailConfirmed','avatarUrl','createdAt','updatedAt']),
        ('user_token', ARRAY['id','userId','type','tokenHash','expiresAt','invalidatedAt','usedAt','sentAt','createdAt']),
        ('auth_session', ARRAY['id','userId','refreshTokenHash','expiresAt','rotatedAt','revokedAt','userAgent','ip','createdAt'])
), table_checks AS (
    SELECT r.name, c.oid, c.relkind, c.relowner, c.relacl, r.columns,
        ARRAY(SELECT a.attname::text FROM pg_attribute a
            WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum) AS actual_columns
    FROM required_tables r
    LEFT JOIN pg_class c ON c.oid = to_regclass(format('public.%I', r.name))
), state AS (
    SELECT
        current_database() = 'doshka_local' AND session_user = :'local_admin'
            AND current_user = session_user AND host(inet_server_addr()) = :'local_address'
            AND EXISTS (SELECT FROM pg_database WHERE datname = current_database() AND pg_get_userbyid(datdba) = session_user)
            AND EXISTS (SELECT FROM pg_extension WHERE extname = 'uuid-ossp'
                AND extnamespace = 'public'::regnamespace AND pg_get_userbyid(extowner) = session_user)
            AND NOT EXISTS (SELECT FROM pg_default_acl)
            AND (SELECT count(*) FROM pg_roles r WHERE rolname IN ('doshka_runtime', 'doshka_migration')
                AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication OR rolinherit)
                AND rolvaliduntil IS NULL
                AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid OR roleid = r.oid)
                AND NOT EXISTS (SELECT FROM pg_db_role_setting WHERE setrole = r.oid)
                AND has_database_privilege(r.oid, current_database(), 'CONNECT')
                AND NOT has_database_privilege(r.oid, current_database(), 'CREATE, TEMPORARY, CONNECT WITH GRANT OPTION')
                AND NOT has_database_privilege(r.oid, 'postgres', 'CONNECT')
                AND NOT has_database_privilege(r.oid, 'template1', 'CONNECT')
                AND has_schema_privilege(r.oid, 'public', 'USAGE')
                AND NOT has_schema_privilege(r.oid, 'public', 'USAGE WITH GRANT OPTION, CREATE WITH GRANT OPTION')
                AND has_schema_privilege(r.oid, 'public', 'CREATE') = (rolname = 'doshka_migration')
                AND NOT EXISTS (SELECT FROM pg_namespace n WHERE n.nspname <> 'public'
                    AND has_schema_privilege(r.oid, n.oid, 'CREATE'))
                AND has_function_privilege(r.oid, to_regprocedure('public.uuid_generate_v4()'), 'EXECUTE')
                AND NOT has_function_privilege(r.oid, to_regprocedure('public.uuid_generate_v4()'), 'EXECUTE WITH GRANT OPTION')) = 2
            AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND pg_get_userbyid(relowner) = 'doshka_runtime')
            AS identity,
        NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
            AND NOT EXISTS (SELECT FROM pg_type WHERE typnamespace = 'public'::regnamespace)
            AS empty,
        (SELECT count(*) FROM table_checks t
            WHERE relkind = 'r' AND pg_get_userbyid(relowner) = 'doshka_migration'
                AND columns <@ actual_columns
                AND EXISTS (SELECT FROM pg_constraint WHERE conrelid = t.oid AND contype = 'p')
                AND (name = 'user' OR EXISTS (SELECT FROM pg_constraint WHERE conrelid = t.oid
                    AND contype = 'f' AND confrelid = to_regclass('public."user"')))
        ) = 3 AND EXISTS (SELECT FROM pg_type WHERE oid = to_regtype('public.user_token_type_enum')
            AND typtype = 'e' AND pg_get_userbyid(typowner) = 'doshka_migration') AS objects_match,
        (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace
            AND pg_get_userbyid(relowner) = 'doshka_migration'
            AND relkind = 'r') = 4
            AND (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'i') = 7
            AND (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace
                AND relkind = 'S' AND relname = 'migrations_id_seq') = 1
            AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace
                AND relkind = 'S' AND relname <> 'migrations_id_seq')
            AND NOT EXISTS (SELECT FROM table_checks WHERE columns <> actual_columns)
            AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace
                AND (relkind NOT IN ('r', 'i', 'S') OR pg_get_userbyid(relowner) <> 'doshka_migration'))
            AS initial_objects_only,
        NOT EXISTS (
            SELECT FROM table_checks t WHERE oid IS NOT NULL AND (
                has_table_privilege((SELECT oid FROM runtime), oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                OR has_any_column_privilege((SELECT oid FROM runtime), oid, 'SELECT, INSERT, UPDATE, REFERENCES')
            )
        ) AS grants_absent,
        (SELECT count(*) FROM table_checks t WHERE oid IS NOT NULL
            AND has_table_privilege((SELECT oid FROM runtime), oid, 'SELECT')
            AND has_table_privilege((SELECT oid FROM runtime), oid, 'INSERT')
            AND has_table_privilege((SELECT oid FROM runtime), oid, 'UPDATE')
            AND has_table_privilege((SELECT oid FROM runtime), oid, 'DELETE') = (name <> 'user')
            AND NOT has_table_privilege((SELECT oid FROM runtime), oid,
                'TRUNCATE, REFERENCES, TRIGGER, SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION, DELETE WITH GRANT OPTION')
            AND NOT has_any_column_privilege((SELECT oid FROM runtime), oid,
                'REFERENCES, SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION')) = 3
            AS grants_match,
        NOT coalesce(has_table_privilege((SELECT oid FROM runtime), to_regclass('public.migrations'),
            'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'), false)
            AND NOT coalesce(has_any_column_privilege((SELECT oid FROM runtime), to_regclass('public.migrations'),
                'SELECT, INSERT, UPDATE, REFERENCES'), false)
            AND NOT coalesce(has_sequence_privilege((SELECT oid FROM runtime), to_regclass('public.migrations_id_seq'),
                'USAGE, SELECT, UPDATE'), false) AS history_private
)
SELECT jsonb_build_object(
    'cluster', system_identifier::text,
    'started', extract(epoch FROM pg_postmaster_start_time())::text,
    'history', :'probe_history'::jsonb,
    'initialObjectsOnly', initial_objects_only,
    'state', CASE
        WHEN identity IS NOT TRUE OR history_private IS NOT TRUE THEN 'unknown'
        WHEN empty AND :'probe_history' = 'null' THEN 'unapplied'
        WHEN NOT objects_match OR :'probe_history' IN ('null', '[]') THEN 'unknown'
        WHEN grants_absent AND initial_objects_only THEN 'grants-pending'
        WHEN grants_match THEN 'ready'
        ELSE 'unknown'
    END
) AS result
FROM state, pg_control_system()
\gset schema_
