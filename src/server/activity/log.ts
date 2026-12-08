import "server-only";
import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/server/db";
import { activityLog, statuses, tasks, users, workspaceMembers } from "@/server/db/schema";
import type { ActivityChanges } from "@/lib/activity";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** A transaction, or the database itself: whatever the caller is already writing with. */
type Writer = Pick<typeof db, "insert" | "select">;

/** Writes one history entry about a task, by the signed-in member. */
export async function recordTaskActivity(tx: Writer, ws: WorkspaceContext, taskId: number, action: string, changes?: ActivityChanges) {
  await tx.insert(activityLog).values({
    workspaceId: ws.id,
    entityType: "task",
    entityId: taskId,
    actorMemberId: ws.memberId,
    action,
    changes: changes ?? null,
  });
}

/** Writes one history entry about the Workspace itself (people joining, leaving, role changes). */
export async function recordWorkspaceActivity(
  tx: Writer,
  ws: { id: number; memberId: number },
  action: string,
  changes?: Record<string, unknown>,
) {
  await tx.insert(activityLog).values({
    workspaceId: ws.id,
    entityType: "workspace",
    entityId: ws.id,
    actorMemberId: ws.memberId,
    action,
    changes: changes ?? null,
  });
}

/** Writes one history entry about a project's settings (name, key, statuses, archive, delete). Shown in the Workspace's Activity. */
export async function recordProjectActivity(
  tx: Writer,
  ws: { id: number; memberId: number },
  projectId: number,
  action: string,
  changes: Record<string, unknown>,
) {
  await tx.insert(activityLog).values({
    workspaceId: ws.id,
    entityType: "project",
    entityId: projectId,
    actorMemberId: ws.memberId,
    action,
    changes,
  });
}

/** Writes a "status changed" entry unless the status is the same. The names are stored as they read now. */
export async function recordStatusChange(tx: Writer, ws: WorkspaceContext, taskId: number, fromStatusId: number, toStatusId: number) {
  if (fromStatusId === toStatusId) return;
  const rows = await tx
    .select({ id: statuses.id, name: statuses.name })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, ws.id), inArray(statuses.id, [fromStatusId, toStatusId])));
  const name = (id: number) => rows.find((r) => r.id === id)?.name ?? "a status";
  await recordTaskActivity(tx, ws, taskId, "task.status_changed", { from: name(fromStatusId), to: name(toStatusId) });
}

/**
 * Writes a "description edited" entry, but not when this member already did so in the last ten
 * minutes: the description saves as you type, and one editing session should read as one line.
 */
export async function recordDescriptionEdit(tx: Writer, ws: WorkspaceContext, taskId: number) {
  const since = new Date(Date.now() - 10 * 60 * 1000);
  const [recent] = await tx
    .select({ id: activityLog.id })
    .from(activityLog)
    .where(
      and(
        eq(activityLog.workspaceId, ws.id),
        eq(activityLog.entityType, "task"),
        eq(activityLog.entityId, taskId),
        eq(activityLog.actorMemberId, ws.memberId),
        eq(activityLog.action, "task.description_changed"),
        gt(activityLog.createdAt, since),
      ),
    )
    .limit(1);
  if (!recent) await recordTaskActivity(tx, ws, taskId, "task.description_changed");
}

/** One history entry as the panel shows it. */
export type ActivityRow = {
  action: string;
  changes: ActivityChanges | null;
  actor: { uuid: string; name: string };
  /** ISO timestamp. */
  at: string;
};

/** The history of one task of a project, newest first. Loaded only for the open task panel. */
export async function listTaskActivity(ws: WorkspaceContext, projectId: number, taskUuid: string): Promise<ActivityRow[]> {
  const rows = await db
    .select({
      action: activityLog.action,
      changes: activityLog.changes,
      actorUuid: workspaceMembers.uuid,
      actorName: users.name,
      at: activityLog.createdAt,
    })
    .from(activityLog)
    .innerJoin(tasks, and(eq(tasks.id, activityLog.entityId), eq(tasks.workspaceId, activityLog.workspaceId)))
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, activityLog.actorMemberId), eq(workspaceMembers.workspaceId, activityLog.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(activityLog.workspaceId, ws.id),
        eq(activityLog.entityType, "task"),
        eq(tasks.uuid, taskUuid),
        eq(tasks.projectId, projectId),
        isNull(tasks.deletedAt),
      ),
    )
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id));

  return rows.map((r) => ({
    action: r.action,
    changes: r.changes as ActivityChanges | null,
    actor: { uuid: r.actorUuid, name: r.actorName },
    at: r.at.toISOString(),
  }));
}

/** One entry of the Workspace's own history (people and settings), with the details as stored. */
export type WorkspaceActivityRow = {
  action: string;
  changes: Record<string, unknown> | null;
  actor: { name: string };
  /** ISO timestamp. */
  at: string;
};

/** The Workspace's latest history, newest first. Callers decide who may see it (Owner and Admin). */
export async function listWorkspaceActivity(ws: WorkspaceContext, limit = 50): Promise<WorkspaceActivityRow[]> {
  const rows = await db
    .select({ action: activityLog.action, changes: activityLog.changes, actorName: users.name, at: activityLog.createdAt })
    .from(activityLog)
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, activityLog.actorMemberId), eq(workspaceMembers.workspaceId, activityLog.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(activityLog.workspaceId, ws.id),
        or(and(eq(activityLog.entityType, "workspace"), eq(activityLog.entityId, ws.id)), eq(activityLog.entityType, "project")),
      ),
    )
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
    .limit(limit);

  return rows.map((r) => ({
    action: r.action,
    changes: r.changes as Record<string, unknown> | null,
    actor: { name: r.actorName },
    at: r.at.toISOString(),
  }));
}
