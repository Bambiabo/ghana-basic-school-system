# Vibrant Migration Backup and Rollback

## Before migration

1. Obtain written approval for the migration copy or production run.
2. Record the database host and exact database name.
3. Take a timestamped logical or physical backup.
4. Export a manifest of record counts and checksums for all tenant tables.
5. Preserve original admission numbers, payment totals and historical score records.
6. Verify the backup can be restored in a separate database.

PostgreSQL logical backup example:

```bash
pg_dump --format=custom --no-owner "<DATABASE_URL>" \
  --file="vibrant-pre-migration-$(date +%Y%m%d-%H%M%S).dump"
```

Do not remove or rewrite the backup after migration.

## Admin Panel JSON export

The Admin Panel can download school-scoped Firestore collections as a timestamped JSON file. The export includes record counts and reads in pages, but it is collected collection-by-collection and is not a transactionally consistent snapshot. It does not back up Firebase Authentication accounts or the PostgreSQL database.

Treat the downloaded file as a portable data export, not the only disaster-recovery backup. Store it in encrypted, access-controlled storage. Configure a scheduled Firestore managed export to a protected Cloud Storage bucket and periodically test restoring it to a separate project. The application does not provide an in-app restore operation.

## Staging migration

Set `ALLOW_STAGING_MIGRATION=true` and never set `NODE_ENV=production`.

```bash
cd backend
ALLOW_STAGING_MIGRATION=true \
VIBRANT_SCHOOL_ID="<one-permanent-vibrant-uuid>" \
npm run migrate:vibrant
```

The script is idempotent. It:

- Creates exactly one Vibrant school record when given the permanent ID
- Backfills only rows with no `school_id`
- Creates the permanent admission counter
- Prints before/after counts
- Reports orphan records
- Reports payment totals and duplicate admission numbers

Do not approve the migration until `clean` is `true`.

## Rollback

For a copy/staging migration:

1. Stop the application against the copy.
2. Restore or discard the copy.
3. Do not reuse issued admission numbers.

For an approved production migration:

1. Stop writes and application traffic.
2. Restore the timestamped database backup in place or a new recovery database.
3. Re-point the application to the restored database after health checks.
4. Compare user, student, score, attendance, fee and payment counts.
5. Compare payment totals and a sample of admission numbers.
6. Record the rollback reason and affected records in an incident log.

The pre-migration backup is the source of truth. Do not implement a "quick fix" rollback that deletes or overwrites live tenant data.
