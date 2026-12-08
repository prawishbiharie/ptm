#!/usr/bin/env bash
# Writes a compressed PostgreSQL backup to backups/ptm-<timestamp>.dump and keeps the newest BACKUP_KEEP (default 14).
#
#   pnpm db:backup                      local development: runs pg_dump inside the ptm-db container (Docker must be running)
#   PTM_BACKUP_URL=postgres://... pnpm db:backup   any other database: runs the pg_dump installed on this machine
#
# The file holds everything, passwords hashes and sessions included: store it somewhere private and, off this machine, encrypted.
set -euo pipefail

cd "$(dirname "$0")/.."
dir="${BACKUP_DIR:-backups}"
keep="${BACKUP_KEEP:-14}"
mkdir -p "$dir"
chmod 700 "$dir"

file="$dir/ptm-$(date -u +%Y%m%dT%H%M%SZ).dump"
partial="$file.partial"
trap 'rm -f "$partial"' EXIT

if [[ -n "${PTM_BACKUP_URL:-}" ]]; then
  pg_dump --format=custom --no-owner --dbname "$PTM_BACKUP_URL" --file "$partial"
else
  docker exec ptm-db pg_dump --format=custom --no-owner -U ptm -d ptm > "$partial"
fi

# A dump that cannot be listed is not a backup.
if [[ -n "${PTM_BACKUP_URL:-}" ]]; then
  pg_restore --list "$partial" > /dev/null
else
  docker exec -i ptm-db pg_restore --list < "$partial" > /dev/null
fi

chmod 600 "$partial"
mv "$partial" "$file"
echo "Backup written: $file ($(du -h "$file" | cut -f1))"

# Keep the newest $keep backups.
ls -1t "$dir"/ptm-*.dump 2>/dev/null | tail -n +"$((keep + 1))" | while read -r old; do
  rm -f "$old"
  echo "Removed old backup: $old"
done
