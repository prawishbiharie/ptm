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
const pool = globalForDb.ptmPool ?? new Pool({ connectionString, max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.ptmPool = pool;

/**
 * The database client. Import it only from `src/server` code (services and query helpers),
 * never from components or route handlers directly: all data access goes through
 * Workspace-scoped helpers (see docs/conventions.md).
 */
export const db = drizzle(pool, { schema, casing: "snake_case" });

export type Database = typeof db;
