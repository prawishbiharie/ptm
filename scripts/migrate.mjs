// Applies the database migrations, then exits. Runs on every container start (see docker-entrypoint.sh)
// and can be run by hand: `DATABASE_URL=... node scripts/migrate.mjs`.
// It uses only `pg` and `drizzle-orm`, so the production image does not need drizzle-kit.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const folder = process.env.MIGRATIONS_DIR ?? "src/server/db/migrations";
// One session-level advisory lock, so two instances starting together do not migrate at the same time.
const LOCK_ID = 7_410_001;

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
  // The running version keeps serving while this migrates. A migration that has to wait for a busy table gives up after
  // 10 s (the deploy fails and the old version keeps running) instead of queueing every request behind its lock.
  await client.query("set lock_timeout = '10s'");
  await migrate(drizzle(client), { migrationsFolder: folder });
  console.log(JSON.stringify({ level: "info", event: "migrations_applied", folder }));
} catch (error) {
  console.error(JSON.stringify({ level: "error", event: "migration_failed", message: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
