-- The coordinator acquires the migration advisory lock and rechecks the
-- catalog and cluster identity in this transaction before including this file.
SET LOCAL password_encryption = 'scram-sha-256';

CREATE ROLE doshka_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE doshka_migration LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS;

-- psql reads passwords from its input stream, separate from this SQL file.
\password doshka_runtime
\password doshka_migration

REVOKE ALL ON DATABASE doshka_local FROM PUBLIC;
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE doshka_local TO doshka_runtime, doshka_migration;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO doshka_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO doshka_migration;

CREATE EXTENSION "uuid-ossp" WITH SCHEMA public;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.uuid_generate_v4() TO doshka_runtime, doshka_migration;
