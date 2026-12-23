\getenv runtime_password DB_FIXTURE_RUNTIME_PASSWORD
\getenv migration_password DB_FIXTURE_MIGRATION_PASSWORD

BEGIN;
CREATE ROLE fixture_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD :'runtime_password';
CREATE ROLE fixture_migration LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD :'migration_password';

REVOKE ALL ON DATABASE :"fixture_database" FROM PUBLIC;
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE :"fixture_database" TO fixture_runtime, fixture_migration;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO fixture_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO fixture_migration;

CREATE EXTENSION "uuid-ossp" WITH SCHEMA public;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.uuid_generate_v4() TO fixture_runtime, fixture_migration;

COMMENT ON DATABASE :"fixture_database" IS 'Doshka disposable PostgreSQL role fixture';
COMMIT;
