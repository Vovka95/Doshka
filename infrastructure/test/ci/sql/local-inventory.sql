WITH roles AS (
    SELECT * FROM pg_roles WHERE rolname IN ('doshka_runtime', 'doshka_migration')
), database AS (
    SELECT * FROM pg_database WHERE datname = current_database()
), app_schema AS (
    SELECT * FROM pg_namespace WHERE nspname = 'public'
), basic AS (
    SELECT current_database() = 'doshka_local'
        AND session_user = :'local_admin'
        AND current_user = session_user
        AND host(inet_server_addr()) = :'local_address'
        AND current_setting('server_version_num')::integer BETWEEN 160000 AND 169999
        AND EXISTS (SELECT FROM database WHERE pg_get_userbyid(datdba) = session_user)
        AND EXISTS (SELECT FROM pg_roles WHERE rolname = session_user AND rolsuper)
        AND NOT EXISTS (
            SELECT FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> session_user
                AND rolname NOT IN ('doshka_runtime', 'doshka_migration')
        )
        AND NOT EXISTS (
            SELECT FROM pg_database WHERE datname NOT IN ('doshka_local', 'postgres', 'template0', 'template1')
        )
        AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
        AND NOT EXISTS (SELECT FROM pg_type WHERE typnamespace = 'public'::regnamespace)
        AND NOT EXISTS (SELECT FROM pg_default_acl)
        AND NOT EXISTS (
            SELECT FROM pg_namespace
            WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_'
        )
        AND NOT EXISTS (SELECT FROM pg_extension WHERE extname NOT IN ('plpgsql', 'uuid-ossp'))
        AND EXISTS (SELECT FROM app_schema WHERE pg_get_userbyid(nspowner) = 'pg_database_owner')
        AS matches
), expected_template_acl AS (
    -- PostgreSQL 16 initdb revokes CREATE and TEMPORARY from PUBLIC on both templates.
    SELECT t.datname, p.grantee, session_user::regrole::oid AS grantor, p.privilege_type, false AS is_grantable
    FROM (VALUES ('template0'), ('template1')) t(datname)
    CROSS JOIN (VALUES
        (0::oid, 'CONNECT'),
        (session_user::regrole::oid, 'CONNECT'),
        (session_user::regrole::oid, 'CREATE'),
        (session_user::regrole::oid, 'TEMPORARY')
    ) p(grantee, privilege_type)
), actual_template_acl AS (
    SELECT d.datname::text, a.grantee, a.grantor, a.privilege_type, a.is_grantable
    FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a
    WHERE d.datname IN ('template0', 'template1') AND d.datistemplate AND d.datdba = session_user::regrole::oid
), fresh AS (
    SELECT NOT EXISTS (SELECT FROM roles)
        AND NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'uuid-ossp')
        AND NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
        AND NOT EXISTS (
            SELECT FROM pg_database WHERE datname NOT IN ('template0', 'template1') AND datacl IS NOT NULL
        )
        AND NOT EXISTS (SELECT * FROM expected_template_acl EXCEPT ALL SELECT * FROM actual_template_acl)
        AND NOT EXISTS (SELECT * FROM actual_template_acl EXCEPT ALL SELECT * FROM expected_template_acl)
        AND EXISTS (
            SELECT FROM app_schema
            WHERE nspacl = ARRAY['pg_database_owner=UC/pg_database_owner', '=U/pg_database_owner']::aclitem[]
        )
        AS matches
), provisioned AS (
    SELECT (SELECT count(*) FROM roles) = 2
        AND NOT EXISTS (
            SELECT FROM roles r
            WHERE NOT r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
                OR r.rolinherit OR r.rolreplication OR r.rolbypassrls OR r.rolvaliduntil IS NOT NULL
                OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid OR m.roleid = r.oid)
                OR EXISTS (SELECT FROM pg_db_role_setting s WHERE s.setrole = r.oid)
                OR NOT EXISTS (SELECT FROM pg_authid a WHERE a.oid = r.oid AND a.rolpassword LIKE 'SCRAM-SHA-256$%')
                OR NOT has_database_privilege(r.oid, current_database(), 'CONNECT')
                OR has_database_privilege(r.oid, current_database(), 'CREATE, TEMPORARY, CONNECT WITH GRANT OPTION')
                OR has_database_privilege(r.oid, 'postgres', 'CONNECT')
                OR has_database_privilege(r.oid, 'template1', 'CONNECT')
                OR NOT has_schema_privilege(r.oid, 'public', 'USAGE')
                OR has_schema_privilege(r.oid, 'public', 'USAGE WITH GRANT OPTION, CREATE WITH GRANT OPTION')
                OR has_schema_privilege(r.oid, 'public', 'CREATE') <> (r.rolname = 'doshka_migration')
                OR NOT coalesce(has_function_privilege(r.oid, to_regprocedure('public.uuid_generate_v4()'), 'EXECUTE'), false)
                OR has_function_privilege(r.oid, to_regprocedure('public.uuid_generate_v4()'), 'EXECUTE WITH GRANT OPTION')
        )
        AND NOT EXISTS (
            SELECT FROM database d, aclexplode(d.datacl) a WHERE a.grantee = 0
        )
        AND NOT EXISTS (
            SELECT FROM app_schema s, aclexplode(s.nspacl) a WHERE a.grantee = 0
        )
        AND NOT EXISTS (
            SELECT FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
            WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0
        )
        AND NOT EXISTS (
            SELECT FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND (
                pg_get_userbyid(p.proowner) <> session_user OR NOT EXISTS (
                    SELECT FROM pg_depend d JOIN pg_extension e ON e.oid = d.refobjid
                    WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid
                        AND d.refclassid = 'pg_extension'::regclass AND d.deptype = 'e' AND e.extname = 'uuid-ossp'
                )
            )
        )
        AND NOT EXISTS (
            SELECT FROM pg_proc p CROSS JOIN roles r
            WHERE p.pronamespace = 'public'::regnamespace
                AND p.oid <> to_regprocedure('public.uuid_generate_v4()')
                AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
        )
        AND EXISTS (
            SELECT FROM pg_extension WHERE extname = 'uuid-ossp'
                AND extnamespace = 'public'::regnamespace AND pg_get_userbyid(extowner) = session_user
        )
        AS matches
)
SELECT CASE WHEN basic.matches AND fresh.matches THEN 'fresh'
            WHEN basic.matches AND provisioned.matches THEN 'provisioned'
            ELSE 'unknown' END AS state,
    system_identifier::text AS cluster, session_user::text AS admin
FROM basic, fresh, provisioned, pg_control_system()
\gset catalog_
