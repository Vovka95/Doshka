#!/bin/sh
set -eu

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

is_hex() {
    [ "${#1}" -eq "$2" ] || return 1
    case "$1" in
        *[!0123456789abcdef]*) return 1 ;;
    esac
}

mode=${1:-}
case "$mode" in
    start|bootstrap|grants|transition) ;;
    *) fail 'Unknown PostgreSQL fixture provisioning phase.' ;;
esac

run_id=${DB_FIXTURE_RUN_ID:-}
if [ "${APP_ENV:-}" != test ] ||
    ! is_hex "$run_id" 24 ||
    [ "${POSTGRES_DB:-}" != "doshka_fixture_$run_id" ] ||
    [ "${POSTGRES_USER:-}" != fixture_admin ] ||
    [ "${PGDATA:-}" != /var/lib/postgresql/data/fixture ]; then
    fail 'Invalid disposable PostgreSQL fixture target.'
fi

if [ "$mode" = start ] || [ "$mode" = bootstrap ]; then
    admin=${POSTGRES_PASSWORD:-}
    runtime=${DB_FIXTURE_RUNTIME_PASSWORD:-}
    migration=${DB_FIXTURE_MIGRATION_PASSWORD:-}
    if ! is_hex "$admin" 64 || ! is_hex "$runtime" 64 ||
        ! is_hex "$migration" 64 || [ "$admin" = "$runtime" ] ||
        [ "$admin" = "$migration" ] || [ "$runtime" = "$migration" ]; then
        fail 'The PostgreSQL fixture requires three distinct synthetic fixture credentials.'
    fi
fi

if [ "$(stat -f -c %T /var/lib/postgresql/data)" != tmpfs ]; then
    fail 'The PostgreSQL fixture requires disposable tmpfs storage.'
fi

if [ "$mode" = start ]; then
    [ ! -e "$PGDATA/PG_VERSION" ] || fail 'The PostgreSQL fixture requires a fresh cluster.'
    set -- postgres -c "cluster_name=$POSTGRES_DB"
    case "${DB_FIXTURE_SERVER_TLS-0}" in
        0) set -- "$@" -c ssl=off ;;
        1)
            tls_dir=/var/lib/postgresql/data/fixture-tls
            if [ ! -s /db-fixture/tls/server.crt ] || [ ! -s /db-fixture/tls/server.key ]; then
                fail 'The TLS fixture requires a server certificate and key.'
            fi
            install -d -m 0700 -o postgres -g postgres "$tls_dir"
            install -m 0600 -o postgres -g postgres /db-fixture/tls/server.crt "$tls_dir/server.crt"
            install -m 0600 -o postgres -g postgres /db-fixture/tls/server.key "$tls_dir/server.key"
            set -- "$@" -c ssl=on -c "ssl_cert_file=$tls_dir/server.crt" \
                -c "ssl_key_file=$tls_dir/server.key" -c hba_file=/db-fixture/pg_hba.tls.conf
            ;;
        *) fail 'Invalid PostgreSQL fixture TLS mode.' ;;
    esac
    # Keep the entrypoint's executable check off the Docker Desktop bind mount.
    if ! install -m 0644 /db-fixture/init.sh /docker-entrypoint-initdb.d/10-db-fixture.sh; then
        fail 'Could not stage the PostgreSQL fixture init hook.'
    fi
    exec docker-entrypoint.sh "$@"
fi

unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
if ! psql -X --no-password --quiet --set=ON_ERROR_STOP=1 \
    --host=/var/run/postgresql --port=5432 \
    --username=fixture_admin --dbname="$POSTGRES_DB" \
    --set=fixture_database="$POSTGRES_DB" \
    --file=/db-fixture/sql/target.sql --file="/db-fixture/sql/$mode.sql" \
    >/dev/null 2>&1; then
    fail "PostgreSQL fixture $mode failed. Check the isolated fixture and phase prerequisites."
fi
