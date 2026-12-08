import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/server/db";

/**
 * Health check for the host and uptime monitors: 200 when the app can reach the database, 503 when it cannot.
 * It is public and says nothing about the app beyond "ok" or "unavailable".
 */
const TIMEOUT_MS = 3000;

export async function GET() {
  // Opts out of prerendering: the answer must come from a live database check on every call.
  await connection();
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, reject) => setTimeout(() => reject(new Error("database timeout")), TIMEOUT_MS)),
    ]);
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(JSON.stringify({ level: "error", event: "health_check_failed", message: error instanceof Error ? error.message : String(error) }));
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
