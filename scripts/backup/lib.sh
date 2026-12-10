# Shared helpers for backup.sh and restore-drill.sh. Postgres client tools run in a container that
# matches the server's major version, so no local install is needed:
#   PG_CONTAINER=<name>  run inside an existing container (local Supabase: supabase_db_<project>)
#   otherwise            docker run postgres:${PG_MAJOR:-17}
pgrun() {
  if [ -n "${PG_CONTAINER:-}" ]; then
    docker exec -i "$PG_CONTAINER" "$@"
  else
    docker run --rm -i --network host "postgres:${PG_MAJOR:-17}" "$@"
  fi
}

# Row count of every table in the public schema, one "table=count" per line, sorted.
# Counts only: the manifest never contains data.
COUNTS_SQL="select table_name || '=' || (xpath('/row/n/text()', query_to_xml(
  format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
  order by 1"
