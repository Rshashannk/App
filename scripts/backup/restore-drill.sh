#!/usr/bin/env bash
# Restore drill (issue #10): decrypts a backup and restores it into a database whose schema was
# just rebuilt from the migrations (`supabase db reset`, or a fresh project with migrations
# applied), then proves every public table has exactly the row count recorded at backup time.
#
#   DB_URL=postgresql://... (empty, migrated)  AGE_IDENTITY=key.txt \
#     scripts/backup/restore-drill.sh BACKUP.dump.age BACKUP.counts
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"

dump=${1:?usage: restore-drill.sh BACKUP.dump.age BACKUP.counts}
expected=${2:?usage: restore-drill.sh BACKUP.dump.age BACKUP.counts}
: "${DB_URL:?DB_URL is required}"
: "${AGE_IDENTITY:?AGE_IDENTITY (age private key file) is required}"

age --decrypt --identity "$AGE_IDENTITY" "$dump" \
  | pgrun pg_restore --data-only --no-owner --no-privileges --single-transaction \
      --exit-on-error --dbname "$DB_URL"

actual=$(mktemp)
pgrun psql "$DB_URL" -v ON_ERROR_STOP=1 -At -c "$COUNTS_SQL" > "$actual"
if ! diff -u "$expected" "$actual"; then
  echo "restore drill FAILED: row counts differ from the backup manifest" >&2
  exit 1
fi
echo "restore drill passed: $(wc -l < "$actual") tables, every row count matches"
