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
    start|bootstrap|grants) ;;
    *) fail 'Unknown DSH-39 provisioning phase.' ;;
esac

run_id=${DSH39_RUN_ID:-}
if [ "${APP_ENV:-}" != test ] ||
    ! is_hex "$run_id" 24 ||
    [ "${POSTGRES_DB:-}" != "dsh39_$run_id" ] ||
    [ "${POSTGRES_USER:-}" != dsh39_admin ] ||
    [ "${PGDATA:-}" != /var/lib/postgresql/data/dsh39 ]; then
    fail 'Invalid DSH-39 fixture target.'
fi

if [ "$mode" != grants ]; then
    admin=${POSTGRES_PASSWORD:-}
    runtime=${DSH39_RUNTIME_PASSWORD:-}
    migration=${DSH39_MIGRATION_PASSWORD:-}
    if ! is_hex "$admin" 64 || ! is_hex "$runtime" 64 ||
        ! is_hex "$migration" 64 || [ "$admin" = "$runtime" ] ||
        [ "$admin" = "$migration" ] || [ "$runtime" = "$migration" ]; then
        fail 'DSH-39 requires three distinct synthetic fixture credentials.'
    fi
fi

if [ "$(stat -f -c %T /var/lib/postgresql/data)" != tmpfs ]; then
    fail 'DSH-39 requires disposable tmpfs storage.'
fi

if [ "$mode" = start ]; then
    [ ! -e "$PGDATA/PG_VERSION" ] || fail 'DSH-39 requires a fresh cluster.'
    exec docker-entrypoint.sh postgres -c "cluster_name=$POSTGRES_DB"
fi

unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
if ! psql -X --no-password --quiet --set=ON_ERROR_STOP=1 \
    --host=/var/run/postgresql --port=5432 \
    --username=dsh39_admin --dbname="$POSTGRES_DB" \
    --set=fixture_database="$POSTGRES_DB" \
    --file=/dsh39/sql/target.sql --file="/dsh39/sql/$mode.sql" \
    >/dev/null 2>&1; then
    fail "DSH-39 $mode failed. Check the isolated fixture and phase prerequisites."
fi
