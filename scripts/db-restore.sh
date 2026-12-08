#!/usr/bin/env bash
# Restores a backup into a NEW database, never over the one in use.
#
#   pnpm db:restore backups/ptm-20261208T101500Z.dump            restores into a database named ptm_restore
#   pnpm db:restore backups/ptm-20261208T101500Z.dump ptm_check  restores into ptm_check
#
# Local development (Docker, the ptm-db container). For another server, run pg_restore yourself with
# --create or into an empty database. To switch the app to the restored copy, point DATABASE_URL at it
# (or rename the databases) and restart the app. Refuses to touch an existing database.
set -euo pipefail

cd "$(dirname "$0")/.."
file="${1:-}"
target="${2:-ptm_restore}"

if [[ -z "$file" || ! -f "$file" ]]; then
  echo "Usage: pnpm db:restore <backup file> [new database name]" >&2
  exit 1
fi
if [[ ! "$target" =~ ^[a-z][a-z0-9_]{0,62}$ ]]; then
  echo "The database name must be lowercase letters, digits and underscores, starting with a letter." >&2
  exit 1
fi
if [[ "$target" == "ptm" ]]; then
  echo "Refusing to restore over the live database \"ptm\". Restore into a new name, then switch." >&2
  exit 1
fi

exists="$(docker exec ptm-db psql -U ptm -d postgres -tAc "select 1 from pg_database where datname = '$target'")"
if [[ -n "$exists" ]]; then
  echo "Database \"$target\" already exists. Pick another name or drop it first." >&2
  exit 1
fi

docker exec ptm-db createdb -U ptm "$target"
docker exec -i ptm-db pg_restore --no-owner --exit-on-error -U ptm -d "$target" < "$file"
echo "Restored $file into database \"$target\"."
echo "Check it:   docker exec -it ptm-db psql -U ptm -d $target"
echo "Switch to it: set DATABASE_URL to .../$target and restart the app."
