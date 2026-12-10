# Backup and restore

**Status:** in place from issue #10. The restore drill runs in CI on every pull request.

## What is backed up
- **Data:** the data of the `public`, `auth` and `app_private` schemas. This covers accounts, circles, check-ins, reminders, doses, alerts, audit history and consents.
- **Schema:** not part of the backup. It is rebuilt from `supabase/migrations`, which are the source of truth.
- **Format:** `pg_dump --format=custom --data-only`, piped straight into `age --encrypt` to a public key. Nothing unencrypted is written to disk.
- **Manifest:** each backup comes with a `.counts` file that holds row counts per table and no data. The drill uses it to prove a restore is complete.

## Nightly backup (hosted)
The `.github/workflows/backup.yml` workflow runs at 20:30 UTC every day and can also be started by hand. It keeps each backup as a workflow artifact for **7 days**.

One-time setup by the owner:
1. On your own computer (never in CI or chat), run `age-keygen -o family-checkin-backup.key`. It prints `Public key: age1…`.
2. Store `family-checkin-backup.key` offline, for example in a password manager. Without it no backup can be read, and losing it means losing the backups.
3. In the repository settings, under Secrets and variables, then Actions:
   - Variable `BACKUP_AGE_RECIPIENT` = the `age1…` public key.
   - Secret `BACKUP_DB_URL` = the Supabase **session pooler** connection string (Project settings, Database, Connection string, Session pooler; IPv4, port 5432) with the database password.
4. Run the workflow once by hand (Actions, Nightly encrypted backup, Run workflow) and check that the artifact appears.

Until both are set, the workflow skips with a warning.

## Restore drill
CI proves the procedure on every pull request, in the "Migrations, pgTAP, generated types drift" job:
1. It backs up the local database after the integration tests have filled it.
2. It wipes the database with `supabase db reset`.
3. It restores the backup and compares every table's row count with the manifest.

To repeat the drill against a real backup (do this once a quarter, and before the first public release):
1. Download a backup artifact (`.dump.age` and `.counts`).
2. Start a database with the current schema and no data: `npm run db:start`, then `npx supabase db reset`. In a real disaster, use a new Supabase project with `supabase db push` instead.
3. Run the restore:
   ```bash
   PG_CONTAINER=supabase_db_family-checkin \
   DB_URL=postgresql://postgres:postgres@localhost:5432/postgres \
   AGE_IDENTITY=family-checkin-backup.key \
   scripts/backup/restore-drill.sh family-checkin-<stamp>.dump.age family-checkin-<stamp>.counts
   ```
4. Expect `restore drill passed: N tables, every row count matches`. Record the date and the result below.

| Date | Backup | Result | By |
|---|---|---|---|
| (first real drill pending) | | | |

## Real recovery
1. Create a new Supabase project and run `supabase db push` with the migrations of the deployed release tag.
2. Restore the newest backup with `scripts/backup/restore-drill.sh`, using that project's session pooler URL as `DB_URL` and leaving `PG_CONTAINER` unset.
3. Set up Vault (`project_url`, `service_role_key`) and the Edge Function secrets again (docs/operations/hosted-setup.md). Then point EAS `EXPO_PUBLIC_SUPABASE_URL` and the key at the new project and ship an update.
4. Push tokens in the backup still work. Each phone re-registers on its next open anyway.
