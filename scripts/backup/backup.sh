#!/usr/bin/env bash
# Encrypted data backup (issue #10). Dumps the data of the public, auth and app_private schemas
# (the schema itself is rebuilt from supabase/migrations), encrypts it to an age public key, and
# writes a row-count manifest used by the restore drill. Nothing unencrypted touches the disk.
#
#   DB_URL=postgresql://...  AGE_RECIPIENT=age1...  scripts/backup/backup.sh OUT_DIR
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"

out=${1:?usage: backup.sh OUT_DIR}
: "${DB_URL:?DB_URL is required}"
: "${AGE_RECIPIENT:?AGE_RECIPIENT (age public key) is required}"
mkdir -p "$out"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
base="$out/family-checkin-$stamp"

pgrun pg_dump "$DB_URL" --format=custom --data-only --no-owner --no-privileges \
  --schema=public --schema=auth --schema=app_private \
  --exclude-table-data=auth.schema_migrations \
  | age --encrypt --recipient "$AGE_RECIPIENT" > "$base.dump.age"

pgrun psql "$DB_URL" -v ON_ERROR_STOP=1 -At -c "$COUNTS_SQL" > "$base.counts"

test -s "$base.dump.age" || { echo "backup is empty" >&2; exit 1; }
echo "$base.dump.age"
