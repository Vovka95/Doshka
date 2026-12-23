-- Both phases run on one psql session. Refuse writes outside the fixture.
SELECT current_database() = :'fixture_database'
    AND session_user = 'fixture_admin'
    AND current_user = session_user
    AND inet_server_addr() IS NULL
    AND current_setting('cluster_name') = :'fixture_database'
    AND current_setting('data_directory') = '/var/lib/postgresql/data/fixture'
    AND current_setting('server_version_num')::integer / 10000 = 16
    AS fixture_matches
\gset

\if :fixture_matches
\else
    DO $$ BEGIN RAISE EXCEPTION 'Unexpected disposable PostgreSQL fixture target'; END; $$;
\endif
