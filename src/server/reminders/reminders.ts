import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { notifications, projects, statuses, taskReminders, tasks, users, workspaceMembers } from "@/server/db/schema";
import { addDays } from "@/lib/dates";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Writer = Pick<typeof db, "select" | "update" | "delete" | "execute">;

export type ReminderKind = "at_due" | "day_before" | "custom";
export const REMINDER_TIME = "09:00";

/** A reminder as the task panel shows it: how it was set, and the moment it is due (ISO, for the browser to show in its own zone). */
export type ReminderInfo = { kind: ReminderKind; remindAt: string; fired: boolean };

function validZone(zone: string | null | undefined) {
  if (!zone) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

/** The moment `time` on calendar day `day` is, where `zone` is: worked out by the database, which knows the zone rules. */
async function momentOf(tx: Writer, day: string, time: string, zone: string): Promise<Date> {
  const result = await tx.execute(sql`select ((${day}::date + ${time}::time) at time zone ${validZone(zone)}) as t`);
  const value = (result.rows[0] as { t: Date | string }).t;
  return value instanceof Date ? value : new Date(value);
}

/** The member's own time zone, saved on their account ("UTC" until the browser has reported one). */
async function zoneOfMember(tx: Writer, ws: WorkspaceContext, memberId: number) {
  const [row] = await tx
    .select({ zone: users.timeZone })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, ws.id)));
  return validZone(row?.zone);
}

/** A task the member may open: in this Workspace, live, in a project they can see. Returns its id and due day. */
async function findTask(ws: WorkspaceContext, taskUuid: string) {
  const [row] = await db
    .select({ id: tasks.id, dueAt: tasks.dueAt })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt), isNull(tasks.archivedAt)));
  return row ? { id: row.id, dueDay: row.dueAt ? row.dueAt.toISOString().slice(0, 10) : null } : null;
}

export async function getReminder(ws: WorkspaceContext, taskUuid: string): Promise<ReminderInfo | null> {
  const [row] = await db
    .select({ kind: taskReminders.kind, remindAt: taskReminders.remindAt, firedAt: taskReminders.firedAt })
    .from(taskReminders)
    .innerJoin(tasks, and(eq(tasks.id, taskReminders.taskId), eq(tasks.workspaceId, ws.id)))
    .where(and(eq(taskReminders.workspaceId, ws.id), eq(taskReminders.memberId, ws.memberId), eq(tasks.uuid, taskUuid)));
  return row ? { kind: row.kind as ReminderKind, remindAt: row.remindAt.toISOString(), fired: row.firedAt !== null } : null;
}

/**
 * Sets (or replaces) the member's reminder on a task. `at_due` and `day_before` need a due date and are 09:00 in the
 * member's time zone; `custom` takes the moment as given. A moment already past is refused.
 */
export async function setReminder(
  ws: WorkspaceContext,
  taskUuid: string,
  input: { kind: "at_due" | "day_before" } | { kind: "custom"; at: Date },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const task = await findTask(ws, taskUuid);
  if (!task) return { ok: false, error: "That task no longer exists." };
  let remindAt: Date;
  if (input.kind === "custom") {
    remindAt = input.at;
  } else {
    if (!task.dueDay) return { ok: false, error: "Set a due date first, or pick a date and time." };
    remindAt = await momentOf(db, input.kind === "day_before" ? addDays(task.dueDay, -1) : task.dueDay, REMINDER_TIME, await zoneOfMember(db, ws, ws.memberId));
  }
  if (remindAt.getTime() <= Date.now()) return { ok: false, error: "That time has already passed." };
  if (remindAt.getTime() > Date.now() + 5 * 365 * 86_400_000) return { ok: false, error: "Pick a time within the next five years." };
  await db
    .insert(taskReminders)
    .values({ workspaceId: ws.id, memberId: ws.memberId, taskId: task.id, kind: input.kind, remindAt })
    .onConflictDoUpdate({ target: [taskReminders.memberId, taskReminders.taskId], set: { kind: input.kind, remindAt, firedAt: null } });
  return { ok: true };
}

export async function clearReminder(ws: WorkspaceContext, taskUuid: string): Promise<void> {
  await db.delete(taskReminders).where(
    and(
      eq(taskReminders.workspaceId, ws.id),
      eq(taskReminders.memberId, ws.memberId),
      sql`${taskReminders.taskId} = (select id from tasks where uuid = ${taskUuid} and workspace_id = ${ws.id})`,
    ),
  );
}

/**
 * The task's due date changed (or a repeating task moved on): everyone's date-based reminders on it follow, and are
 * armed again. With no due date they go. Reminders at a custom moment are left as they are. A moment that would already
 * be past is dropped rather than fired at once.
 */
export async function rearmReminders(tx: Writer, ws: WorkspaceContext, taskId: number, dueDay: string | null): Promise<void> {
  const rows = await tx
    .select({ id: taskReminders.id, kind: taskReminders.kind, timeOfDay: taskReminders.timeOfDay, memberId: taskReminders.memberId })
    .from(taskReminders)
    .where(and(eq(taskReminders.workspaceId, ws.id), eq(taskReminders.taskId, taskId), inArray(taskReminders.kind, ["at_due", "day_before"])));
  for (const row of rows) {
    if (!dueDay) {
      await tx.delete(taskReminders).where(eq(taskReminders.id, row.id));
      continue;
    }
    const day = row.kind === "day_before" ? addDays(dueDay, -1) : dueDay;
    const at = await momentOf(tx, day, row.timeOfDay, await zoneOfMember(tx, ws, row.memberId));
    if (at.getTime() <= Date.now()) await tx.delete(taskReminders).where(eq(taskReminders.id, row.id));
    else await tx.update(taskReminders).set({ remindAt: at, firedAt: null }).where(eq(taskReminders.id, row.id));
  }
}

/**
 * Turns every reminder that has come due into an inbox notification for its member, once. Runs as the database owner
 * (it crosses Workspaces) and claims rows with `for update skip locked`, so several server processes can run it at once
 * without doubling anything. A reminder whose task is gone, done, canceled or archived, whose project is archived or
 * deleted, or whose member has left, is just marked fired. Returns the Workspaces that got notifications, so their emails can go out.
 */
export async function fireDueReminders(limit = 200): Promise<number[]> {
  return systemDb.transaction(async (tx) => {
    const due = await tx.execute(sql`
      select r.id, r.workspace_id as "workspaceId", r.member_id as "memberId", r.task_id as "taskId"
      from task_reminders r
      where r.fired_at is null and r.remind_at <= now()
      order by r.remind_at
      limit ${limit}
      for update skip locked`);
    // A raw query returns bigint columns as strings.
    const rows = (due.rows as Array<Record<"id" | "workspaceId" | "memberId" | "taskId", string | number>>).map((r) => ({
      id: Number(r.id),
      workspaceId: Number(r.workspaceId),
      memberId: Number(r.memberId),
      taskId: Number(r.taskId),
    }));
    if (rows.length === 0) return [];
    await tx.update(taskReminders).set({ firedAt: new Date() }).where(inArray(taskReminders.id, rows.map((r) => r.id)));

    const live = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .innerJoin(statuses, eq(statuses.id, tasks.statusId))
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          inArray(tasks.id, rows.map((r) => r.taskId)),
          isNull(tasks.deletedAt),
          isNull(tasks.archivedAt),
          isNull(projects.deletedAt),
          isNull(projects.archivedAt),
          inArray(statuses.category, ["not_started", "active"]),
        ),
      );
    const liveIds = new Set(live.map((t) => t.id));
    const members = await tx
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(inArray(workspaceMembers.id, rows.map((r) => r.memberId)), isNull(workspaceMembers.removedAt)));
    const activeIds = new Set(members.map((m) => m.id));

    const toNotify = rows.filter((r) => liveIds.has(r.taskId) && activeIds.has(r.memberId));
    if (toNotify.length > 0) {
      await tx.insert(notifications).values(
        toNotify.map((r) => ({ workspaceId: r.workspaceId, recipientMemberId: r.memberId, actorMemberId: r.memberId, type: "reminder", taskId: r.taskId })),
      );
    }
    return [...new Set(toNotify.map((r) => r.workspaceId))];
  });
}
