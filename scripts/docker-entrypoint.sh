#!/bin/sh
# Container start: check the configuration, apply database migrations, then start the app.
set -eu

fail() {
  echo "{\"level\":\"error\",\"event\":\"bad_configuration\",\"message\":\"$1\"}" >&2
  exit 1
}

[ -n "${DATABASE_URL:-}" ] || fail "DATABASE_URL is not set (the app's restricted database role, ptm_app)"
[ -n "${DATABASE_ADMIN_URL:-}" ] || fail "DATABASE_ADMIN_URL is not set (the database owner: runs migrations and the few jobs that cross Workspaces; see docs/deployment.md)"
[ "$DATABASE_URL" != "$DATABASE_ADMIN_URL" ] || fail "DATABASE_URL and DATABASE_ADMIN_URL are the same: the app must connect as the restricted role ptm_app, or row-level security does nothing"
[ -n "${APP_DB_PASSWORD:-}" ] || echo '{"level":"warn","event":"app_db_password_not_set","message":"APP_DB_PASSWORD is not set: the ptm_app login keeps its current password (set it on the first deploy)."}' >&2
[ -n "${BETTER_AUTH_URL:-}" ] || fail "BETTER_AUTH_URL is not set (the public address, for example https://tasks.example.com)"
case "$BETTER_AUTH_URL" in https://*) ;; *) fail "BETTER_AUTH_URL must start with https:// in production" ;; esac
[ -n "${BETTER_AUTH_SECRET:-}" ] || fail "BETTER_AUTH_SECRET is not set (generate one with: openssl rand -base64 32)"
[ "${#BETTER_AUTH_SECRET}" -ge 32 ] || fail "BETTER_AUTH_SECRET must be at least 32 characters"
[ "$BETTER_AUTH_SECRET" != "replace-with-a-random-32-byte-secret" ] || fail "BETTER_AUTH_SECRET is still the example value"

# Open sign-up needs the installation's own mail server: new accounts must confirm their address, or anyone
# could register someone else's. Invite-only installations may run without one (no password reset by email then).
SIGNUP_MODE_VALUE=$(printf '%s' "${SIGNUP_MODE:-open}" | tr '[:upper:]' '[:lower:]' | tr -d ' ')
if [ "$SIGNUP_MODE_VALUE" != "invite" ]; then
  [ -n "${SMTP_HOST:-}" ] && [ -n "${SMTP_FROM:-}" ] || fail "Open sign-up needs SMTP_HOST and SMTP_FROM (the server's own mail server for account emails), or set SIGNUP_MODE=invite"
fi

MIGRATIONS_DIR=/migrate/migrations node /migrate/migrate.mjs

exec node server.js
