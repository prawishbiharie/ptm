// Daily housekeeping, in three parts.
// 1. Erases for good every Workspace that was deleted more than N days ago (default 30, the time an Owner can still
//    restore it), with everything in it: projects, tasks, comments, members, invitations, history, email settings.
//    People's accounts are not touched. Runs in one transaction per Workspace, so a failure leaves that Workspace whole.
// 2. Empties the Trash the same way: tasks and projects deleted more than N days ago (with their subtasks, comments,
//    labels, notifications and history) and deleted comments. One transaction.
// 3. Removes rows that can never be used again: expired sign-in sessions, expired verification and reset tokens, and
//    invitations that were accepted, revoked or expired more than 90 days ago. Also makes sure the activity log has
//    its monthly partitions for the coming months.
// Safe to run as often as you like (daily is enough).
//
//   DATABASE_ADMIN_URL=... node scripts/purge.mjs [--days 30] [--dry-run]
//   In the container:  node /migrate/purge.mjs
//   Locally:           pnpm db:purge [-- --dry-run]
//
// Uses only `pg`, like migrate.mjs. The tables are found from the database itself (every table with a `workspace_id`
// column) and emptied in foreign-key order, so a new table needs no change here.
import pg from "pg";

// The purge job crosses Workspaces, so it runs as the owner role (the app's restricted role would see nothing).
const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_ADMIN_URL (or DATABASE_URL) is not set.");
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
    // Partitions (the activity log's months) are emptied through their parent table.
    `select c.table_name from information_schema.columns c
       join pg_class k on k.relname = c.table_name and k.relnamespace = 'public'::regnamespace
      where c.table_schema = 'public' and c.column_name = 'workspace_id' and not k.relispartition`,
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

/**
 * Erases what has been in the Trash longer than `days`: deleted projects with everything in them, deleted tasks with
 * their subtasks, and deleted comments. Their notifications and history go too (history keeps titles and names).
 */
async function emptyTrash(client) {
  const cutoff = `now() - make_interval(days => ${Number(days)})`;
  await client.query("begin");
  try {
    await client.query(`create temp table purge_projects on commit drop as
      select id from projects where deleted_at < ${cutoff}`);
    await client.query(`create temp table purge_tasks on commit drop as
      select id from tasks where deleted_at < ${cutoff} or project_id in (select id from purge_projects)`);
    // Never take a parent whose subtasks are staying (cannot happen through the app; a safety net for hand edits).
    await client.query(`delete from purge_tasks p where exists (
      select 1 from tasks c where c.parent_task_id = p.id and c.id not in (select id from purge_tasks))`);
    await client.query(`create temp table purge_comments on commit drop as
      select id from comments where deleted_at < ${cutoff} or task_id in (select id from purge_tasks)`);

    const statements = [
      ["notifications", `delete from notifications where task_id in (select id from purge_tasks) or comment_id in (select id from purge_comments)`],
      ["comments", `delete from comments where id in (select id from purge_comments)`],
      ["task_labels", `delete from task_labels where task_id in (select id from purge_tasks)`],
      ["task_assignees", `delete from task_assignees where task_id in (select id from purge_tasks)`],
      ["task_reminders", `delete from task_reminders where task_id in (select id from purge_tasks)`],
      ["my_day", `delete from my_day where task_id in (select id from purge_tasks)`],
      ["task_key_aliases", `delete from task_key_aliases where task_id in (select id from purge_tasks)`],
      ["activity_log", `delete from activity_log where (entity_type = 'task' and entity_id in (select id from purge_tasks))
        or (entity_type = 'project' and entity_id in (select id from purge_projects))`],
      ["subtasks", `delete from tasks where id in (select id from purge_tasks) and parent_task_id is not null`],
      ["tasks", `delete from tasks where id in (select id from purge_tasks)`],
      ["phases", `delete from phases where project_id in (select id from purge_projects)`],
      ["sections", `delete from sections where project_id in (select id from purge_projects)`],
      ["statuses", `delete from statuses where project_id in (select id from purge_projects)`],
      ["project_key_aliases", `delete from project_key_aliases where project_id in (select id from purge_projects)`],
      ["project_members", `delete from project_members where project_id in (select id from purge_projects)`],
      ["project_user_state", `delete from project_user_state where project_id in (select id from purge_projects)`],
      ["projects", `delete from projects where id in (select id from purge_projects)`],
    ];
    const counts = {};
    for (const [name, sql] of statements) {
      const n = dryRun
        ? (await client.query(sql.replace(/^delete from (\w+)/, "select count(*)::int as n from $1"))).rows[0].n
        : (await client.query(sql)).rowCount;
      if (n) counts[name] = n;
    }
    await client.query(dryRun ? "rollback" : "commit");
    log(dryRun ? "trash_would_empty" : "trash_emptied", { days, rows: counts });
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
}

/** Expired sessions and tokens, and long-finished invitations. Nothing the app can still use. */
async function housekeeping(client) {
  const statements = {
    sessions: `delete from sessions where expires_at < now()`,
    verifications: `delete from verifications where expires_at < now()`,
    // My Day plans for days long gone (the list only ever looks back a few days).
    // Reminders that came due long ago.
    task_reminders: `delete from task_reminders where fired_at < now() - interval '30 days'`,
    my_day: `delete from my_day where plan_date < current_date - 14`,
    two_factor_used_codes: `delete from two_factor_used_codes where used_at < now() - interval '1 day'`,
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
  if (!dryRun) {
    const { rows } = await client.query("select ensure_activity_log_partitions() as created");
    log("activity_partitions_ready", { created: rows[0].created });
  }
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
  await emptyTrash(client);
  await housekeeping(client);
} catch (error) {
  console.error(JSON.stringify({ level: "error", event: "purge_failed", message: error instanceof Error ? error.message : String(error) }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
