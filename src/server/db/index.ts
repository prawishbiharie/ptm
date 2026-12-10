import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
}

// Keep one pool per process. In development, hot reloading re-runs this module,
// so the pool is parked on globalThis to avoid opening a new one on every edit.
const globalForDb = globalThis as unknown as { ptmPool?: Pool };
const pool =
  globalForDb.ptmPool ??
  new Pool({
    connectionString,
    max: 10,
    // Give up on a connection attempt after a few seconds (an error page beats a request that hangs),
    // and let idle connections go so a database restart leaves no dead ones behind.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    // A stuck query or a forgotten open transaction must not hold one of the few connections (and its locks) forever:
    // Postgres cancels a statement after 20 s and closes a session idle inside a transaction after 60 s.
    statement_timeout: 20_000,
    idle_in_transaction_session_timeout: 60_000,
  });
if (!globalForDb.ptmPool) {
  // An idle connection that dies (the database restarted, a network blip) is reported here. Without a listener,
  // Node treats it as an uncaught exception. The pool replaces the connection by itself.
  pool.on("error", (error) => {
    console.error(JSON.stringify({ level: "error", event: "database_connection_lost", message: error.message }));
  });
}
if (process.env.NODE_ENV !== "production") globalForDb.ptmPool = pool;

/**
 * The database client. Import it only from `src/server` code (services and query helpers),
 * never from components or route handlers directly: all data access goes through
 * Workspace-scoped helpers (see docs/conventions.md).
 */
export const db = drizzle(pool, { schema, casing: "snake_case" });

export type Database = typeof db;
