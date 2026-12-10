#!/usr/bin/env bash
set -Eeuo pipefail

ENV_FILE="${LOKATORPAY_BACKUP_ENV:-/etc/lokatorpay/postgres-backup.env}"
if [[ ! -r "$ENV_FILE" ]]; then
  echo "Backup configuration is missing or unreadable: $ENV_FILE" >&2
  exit 1
fi

set -a
source "$ENV_FILE"
set +a

: "${PGHOST:?Set PGHOST in the backup environment file}"
: "${PGDATABASE:?Set PGDATABASE in the backup environment file}"
: "${PGUSER:?Set PGUSER in the backup environment file}"
: "${BACKUP_DIR:?Set BACKUP_DIR in the backup environment file}"
if [[ "$BACKUP_DIR" != /* || "$BACKUP_DIR" == "/" ]]; then
  echo "BACKUP_DIR must be an absolute, non-root directory." >&2
  exit 1
fi

BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
RESTORE_MAINTENANCE_DB="${RESTORE_MAINTENANCE_DB:-postgres}"
RESTORE_PGUSER="${RESTORE_PGUSER:-$PGUSER}"
RESTORE_PGPASSFILE="${RESTORE_PGPASSFILE:-${PGPASSFILE:-}}"
if [[ ! "$BACKUP_RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  echo "BACKUP_RETENTION_DAYS must be a positive integer." >&2
  exit 1
fi

for command_name in pg_dump pg_restore createdb dropdb psql flock; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required PostgreSQL backup command is unavailable: $command_name" >&2
    exit 1
  fi
done

umask 077
mkdir -p -- "$BACKUP_DIR"
chmod 700 -- "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.backup.lock"
if ! flock -n 9; then
  echo "A PostgreSQL backup is already running." >&2
  exit 1
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_path="$BACKUP_DIR/lokatorpay-$timestamp.dump"
temporary_dump="$(mktemp "$BACKUP_DIR/.lokatorpay-$timestamp.XXXXXX")"
restore_database_name="lokatorpay_restore_verify_${timestamp//[^[:alnum:]]/_}_$$"
restore_database=""

cleanup() {
  result=$?
  if [[ -n "${restore_database:-}" ]]; then
      if ! PGUSER="$RESTORE_PGUSER" PGPASSFILE="$RESTORE_PGPASSFILE" \
        dropdb --if-exists --maintenance-db="$RESTORE_MAINTENANCE_DB" "$restore_database"; then
      echo "Failed to drop temporary restore-test database: $restore_database" >&2
      result=1
    fi
  fi
  if [[ -n "${temporary_dump:-}" && -e "$temporary_dump" ]]; then
    rm -f -- "$temporary_dump"
  fi
  exit "$result"
}
trap cleanup EXIT

echo "Creating PostgreSQL backup: $backup_path"
pg_dump --format=custom --no-owner --no-acl --file="$temporary_dump"
if [[ ! -s "$temporary_dump" ]]; then
  echo "pg_dump produced an empty backup." >&2
  exit 1
fi
pg_restore --list "$temporary_dump" >/dev/null

echo "Restoring backup into a disposable database for verification."
PGUSER="$RESTORE_PGUSER" PGPASSFILE="$RESTORE_PGPASSFILE" \
  createdb --maintenance-db="$RESTORE_MAINTENANCE_DB" "$restore_database_name"
restore_database="$restore_database_name"
PGUSER="$RESTORE_PGUSER" PGPASSFILE="$RESTORE_PGPASSFILE" pg_restore \
  --exit-on-error \
  --no-owner \
  --no-acl \
  --dbname="$restore_database" \
  "$temporary_dump"
restored_table_count="$(
  PGUSER="$RESTORE_PGUSER" PGPASSFILE="$RESTORE_PGPASSFILE" psql \
    --dbname="$restore_database" \
    --no-align \
    --tuples-only \
    --command="SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname = 'public'"
)"
if [[ ! "$restored_table_count" =~ ^[0-9]+$ || "$restored_table_count" -lt 1 ]]; then
  echo "Restore verification found no public tables." >&2
  exit 1
fi

mv -- "$temporary_dump" "$backup_path"
temporary_dump=""
find "$BACKUP_DIR" \
  -maxdepth 1 \
  -type f \
  -name 'lokatorpay-*.dump' \
  -mtime "+$BACKUP_RETENTION_DAYS" \
  -delete

echo "Backup and restore verification succeeded; restored tables: $restored_table_count."
