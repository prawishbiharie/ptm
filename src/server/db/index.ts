import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import { currentScope } from "./scope";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
}
// The owner connection, for the few jobs that must cross Workspaces (see `systemDb`). Optional locally: without it
// `systemDb` uses DATABASE_URL, which only works if that role may bypass row-level security.
const adminConnectionString = process.env.DATABASE_ADMIN_URL ?? connectionString;

function makePool(url: string, max: number) {
  return new Pool({
    connectionString: url,
    max,
    // Give up on a connection attempt after a few seconds (an error page beats a request that hangs),
    // and let idle connections go so a database restart leaves no dead ones behind.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    // A stuck query or a forgotten open transaction must not hold one of the few connections (and its locks) forever:
    // Postgres cancels a statement after 20 s and closes a session idle inside a transaction after 60 s.
    statement_timeout: 20_000,
    idle_in_transaction_session_timeout: 60_000,
  });
}

// Keep one pool per process. In development, hot reloading re-runs this module,
// so the pools are parked on globalThis to avoid opening new ones on every edit.
const globalForDb = globalThis as unknown as { ptmPool?: Pool; ptmAdminPool?: Pool };
const pool = globalForDb.ptmPool ?? makePool(connectionString, 10);
const adminPool = adminConnectionString === connectionString ? pool : (globalForDb.ptmAdminPool ?? makePool(adminConnectionString, 3));
if (!globalForDb.ptmPool) {
  // An idle connection that dies (the database restarted, a network blip) is reported here. Without a listener,
  // Node treats it as an uncaught exception. The pool replaces the connection by itself.
  const lost = (error: Error) => {
    console.error(JSON.stringify({ level: "error", event: "database_connection_lost", message: error.message }));
  };
  pool.on("error", lost);
  if (adminPool !== pool) adminPool.on("error", lost);
}
if (process.env.NODE_ENV !== "production") {
  globalForDb.ptmPool = pool;
  globalForDb.ptmAdminPool = adminPool;
}

type ScopedClient = PoolClient & { ptmScope?: string };

// Row-level security does nothing for a role that owns the tables or may bypass it. Checked once per process, on the
// first connection: a misconfigured DATABASE_URL (the owner instead of ptm_app) would otherwise fail silently.
let enforcementChecked = false;
async function checkEnforced(client: PoolClient) {
  if (enforcementChecked) return;
  enforcementChecked = true;
  try {
    const { rows } = await client.query<{ role: string; bypass: boolean }>(
      "select current_user as role, (r.rolsuper or r.rolbypassrls) as bypass from pg_roles r where r.rolname = current_user",
    );
    if (rows[0]?.bypass) {
      console.error(
        JSON.stringify({
          level: process.env.NODE_ENV === "production" ? "error" : "warn",
          event: "rls_not_enforced",
          message: `The app connects as "${rows[0].role}", which bypasses row-level security. Set DATABASE_URL to the restricted role ptm_app and DATABASE_ADMIN_URL to the owner.`,
        }),
      );
    }
  } catch {
    // The check is advice only; a failure here must not stop a request.
  }
}

/**
 * A pool that tells the database who is acting before it runs anything: the user and Workspace of the current
 * request become the settings `app.user_id` and `app.workspace_id`, which the row-level security policies read.
 * A connection is only re-told when the scope differs from the one it was last used with. The name matters:
 * Drizzle recognises a pool by it and then asks for a connection for each transaction.
 */
class ScopedPool {
  private async acquire(): Promise<ScopedClient> {
    const client: ScopedClient = await pool.connect();
    try {
      await checkEnforced(client);
      const scope = await currentScope();
      const tag = `${scope.userId ?? ""}:${scope.workspaceId ?? ""}`;
      if (client.ptmScope !== tag) {
        await client.query("select set_config('app.user_id', $1, false), set_config('app.workspace_id', $2, false)", [
          scope.userId === null ? "" : String(scope.userId),
          scope.workspaceId === null ? "" : String(scope.workspaceId),
        ]);
        client.ptmScope = tag;
      }
      return client;
    } catch (error) {
      client.release(error as Error);
      throw error;
    }
  }

  async query(...args: Parameters<Pool["query"]>) {
    const client = await this.acquire();
    try {
      return await (client.query as (...a: unknown[]) => Promise<unknown>)(...args);
    } finally {
      client.release();
    }
  }

  connect() {
    return this.acquire();
  }
}

/**
 * The database client. Import it only from `src/server` code (services and query helpers),
 * never from components or route handlers directly: all data access goes through
 * Workspace-scoped helpers (see docs/conventions.md).
 *
 * It connects as the restricted role, so row-level security applies: a query sees and changes only rows of the
 * Workspace the current request works in, even if its own filter forgot to say so.
 */
export const db = drizzle({ client: new ScopedPool() as unknown as Pool, schema, casing: "snake_case" });

/**
 * The same client on the owner connection, which row-level security does not apply to. For the audited places
 * that really cross Workspaces (creating a Workspace, invitation links, deleting an account, the sign-up checks).
 * Never use it for ordinary reads and writes, and always filter by Workspace yourself there.
 */
export const systemDb = drizzle(adminPool, { schema, casing: "snake_case" });

export type Database = typeof db;
