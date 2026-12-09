// Daily housekeeping, in two parts.
// 1. Erases for good every Workspace that was deleted more than N days ago (default 30, the time an Owner can still
//    restore it), with everything in it: projects, tasks, comments, members, invitations, history, email settings.
//    People's accounts are not touched. Runs in one transaction per Workspace, so a failure leaves that Workspace whole.
// 2. Removes rows that can never be used again: expired sign-in sessions, expired verification and reset tokens, and
//    invitations that were accepted, revoked or expired more than 90 days ago.
// Safe to run as often as you like (daily is enough).
//
//   DATABASE_URL=... node scripts/purge-deleted-workspaces.mjs [--days 30] [--dry-run]
//   In the container:  node /migrate/purge-deleted-workspaces.mjs
//   Locally:           pnpm db:purge-deleted [-- --dry-run]
//
// Uses only `pg`, like migrate.mjs. The tables are found from the database itself (every table with a `workspace_id`
// column) and emptied in foreign-key order, so a new table needs no change here.
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const daysIndex = args.indexOf("--days");
const days = daysIndex >= 0 ? Number(args[daysIndex + 1]) : 30;
if (!Number.isFinite(days) || days < 1) {
  console.error("--days must be a number of at least 1.");
  process.exit(1);
}

const log = (event, extra = {}) => console.log(JSON.stringify({ level: "info", event, ...extra }));

/** Tables holding a `workspace_id`, ordered so that a table comes before the tables it points to. */
async function deletionOrder(client) {
  const { rows: tableRows } = await client.query(
    `select table_name from information_schema.columns where table_schema = 'public' and column_name = 'workspace_id'`,
  );
  const tables = new Set(tableRows.map((row) => row.table_name));
  const { rows: edges } = await client.query(
    `select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
       from pg_constraint c
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace`,
  );
  // child -> parent: the child's rows must be deleted before the parent's.
  const pointsTo = new Map([...tables].map((table) => [table, new Set()]));
  for (const { child, parent } of edges) {
    if (child !== parent && tables.has(child) && tables.has(parent)) pointsTo.get(child).add(parent);
  }
  const order = [];
  const remaining = new Set(tables);
  while (remaining.size > 0) {
    // A table can go now when no remaining table still points to it.
    const next = [...remaining].find((table) => ![...remaining].some((other) => other !== table && pointsTo.get(other).has(table)));
    if (!next) throw new Error(`Foreign keys form a cycle among: ${[...remaining].join(", ")}`);
    order.push(next);
    remaining.delete(next);
  }
  return order;
}

/** Expired sessions and tokens, and long-finished invitations. Nothing the app can still use. */
async function housekeeping(client) {
  const statements = {
    sessions: `delete from sessions where expires_at < now()`,
    verifications: `delete from verifications where expires_at < now()`,
    invitations: `delete from invitations
      where coalesce(accepted_at, revoked_at, expires_at) < now() - interval '90 days'`,
  };
  const counts = {};
  for (const [table, sql] of Object.entries(statements)) {
    if (dryRun) {
      const { rows } = await client.query(sql.replace(/^delete from/, "select count(*)::int as n from"));
      counts[table] = rows[0].n;
    } else {
      counts[table] = (await client.query(sql)).rowCount;
    }
  }
  log(dryRun ? "housekeeping_would_remove" : "housekeeping_done", { rows: counts });
}

const client = new pg.Client({ connectionString: url });
let purged = 0;
try {
  await client.connect();
  const { rows: due } = await client.query(
    `select id, uuid, name, deleted_at from workspaces
      where deleted_at is not null and deleted_at < now() - make_interval(days => $1::int) order by id`,
    [days],
  );
  if (due.length === 0) {
    log("purge_nothing_due", { days });
  } else {
    const order = await deletionOrder(client);
    for (const workspace of due) {
      if (dryRun) {
        log("purge_would_delete", { workspace: workspace.uuid, deletedAt: workspace.deleted_at });
        continue;
      }
      await client.query("begin");
      try {
        const counts = {};
        for (const table of order) {
          const result = await client.query(`delete from "${table}" where workspace_id = $1`, [workspace.id]);
          if (result.rowCount) counts[table] = result.rowCount;
        }
        await client.query("delete from workspaces where id = $1", [workspace.id]);
        await client.query("commit");
        purged += 1;
        log("workspace_purged", { workspace: workspace.uuid, rows: counts });
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
    log(dryRun ? "purge_dry_run_done" : "purge_done", { days, found: due.length, purged });
  }
  await housekeeping(client);
} catch (error) {
  console.error(JSON.stringify({ level: "error", event: "purge_failed", message: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
