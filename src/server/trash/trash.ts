import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { activityLog, projects, tasks, users, workspaceMembers } from "@/server/db/schema";
import { canDeleteProject, canEditProject } from "@/lib/roles";
import { recordProjectActivity, recordTaskActivity } from "@/server/activity/log";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type TrashedTask = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  project: { uuid: string; name: string; archived: boolean };
  /** The parent's key when this is a subtask deleted on its own. */
  parentKey: string | null;
  /** How many subtasks went to the Trash together with it. */
  subtaskCount: number;
  deletedBy: string | null;
  /** ISO timestamp. */
  deletedAt: string;
};

export type TrashedProject = {
  uuid: string;
  name: string;
  key: string;
  deletedBy: string | null;
  /** ISO timestamp. */
  deletedAt: string;
};

export type RestoreResult = { ok: true } | { ok: false; error: string };

/** The most that is listed on the page; older entries stay in the database. */
const LIMIT = 200;

const parent = alias(tasks, "parent_task");
const child = alias(tasks, "child_task");

/** Who did the latest `action` to each entity, by internal id. */
async function lastActors(ws: WorkspaceContext, entityType: "task" | "project", action: string, ids: number[]) {
  if (ids.length === 0) return new Map<number, string>();
  const rows = await db
    .select({ entityId: activityLog.entityId, name: users.name })
    .from(activityLog)
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, activityLog.actorMemberId), eq(workspaceMembers.workspaceId, activityLog.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(activityLog.workspaceId, ws.id), eq(activityLog.entityType, entityType), eq(activityLog.action, action), inArray(activityLog.entityId, ids)))
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id));
  const actors = new Map<number, string>();
  for (const row of rows) if (!actors.has(row.entityId)) actors.set(row.entityId, row.name);
  return actors;
}

/**
 * Deleted tasks the member can see, newest first. A subtask that went with its parent is not listed on its own:
 * it counts under the parent and comes back with it. A subtask deleted alone is listed when its parent is still live.
 */
export async function listTrashedTasks(ws: WorkspaceContext): Promise<TrashedTask[]> {
  if (!canEditProject(ws.role)) return [];
  const rows = await db
    .select({
      id: tasks.id,
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      deletedAt: tasks.deletedAt,
      projectUuid: projects.uuid,
      projectName: projects.name,
      projectKey: projects.key,
      projectArchivedAt: projects.archivedAt,
      parentNumber: parent.number,
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId)))
    .leftJoin(parent, eq(parent.id, tasks.parentTaskId))
    .where(and(eq(tasks.workspaceId, ws.id), isNotNull(tasks.deletedAt), visibleProjects(ws, { archived: true }), or(isNull(tasks.parentTaskId), isNull(parent.deletedAt))))
    .orderBy(desc(tasks.deletedAt), desc(tasks.id))
    .limit(LIMIT);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [actors, withParent] = await Promise.all([
    lastActors(ws, "task", "task.deleted", ids),
    // Subtasks deleted in the same moment as their parent.
    db
      .select({ parentId: child.parentTaskId, deletedAt: child.deletedAt })
      .from(child)
      .where(and(eq(child.workspaceId, ws.id), inArray(child.parentTaskId, ids), isNotNull(child.deletedAt))),
  ]);

  return rows.map((r) => ({
    uuid: r.uuid,
    key: `${r.projectKey}-${r.number}`,
    title: r.title,
    project: { uuid: r.projectUuid, name: r.projectName, archived: r.projectArchivedAt !== null },
    parentKey: r.parentNumber !== null ? `${r.projectKey}-${r.parentNumber}` : null,
    subtaskCount: withParent.filter((c) => c.parentId === r.id && c.deletedAt?.getTime() === r.deletedAt!.getTime()).length,
    deletedBy: actors.get(r.id) ?? null,
    deletedAt: r.deletedAt!.toISOString(),
  }));
}

/** Deleted projects, for Owners and Admins (they alone delete and restore projects). */
export async function listTrashedProjects(ws: WorkspaceContext): Promise<TrashedProject[]> {
  if (!canDeleteProject(ws.role)) return [];
  const rows = await db
    .select({ id: projects.id, uuid: projects.uuid, name: projects.name, key: projects.key, deletedAt: projects.deletedAt })
    .from(projects)
    .where(and(eq(projects.workspaceId, ws.id), isNotNull(projects.deletedAt)))
    .orderBy(desc(projects.deletedAt), desc(projects.id));
  const actors = await lastActors(ws, "project", "project.deleted", rows.map((r) => r.id));
  return rows.map((r) => ({ uuid: r.uuid, name: r.name, key: r.key, deletedBy: actors.get(r.id) ?? null, deletedAt: r.deletedAt!.toISOString() }));
}

/**
 * Brings a deleted task back with the subtasks that were deleted together with it. A subtask deleted
 * alone needs its parent to be live; a task in an archived project waits until the project is restored.
 */
export async function restoreTask(ws: WorkspaceContext, taskUuid: string): Promise<RestoreResult> {
  if (!canEditProject(ws.role)) return { ok: false, error: "You do not have access to restore tasks." };
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, deletedAt: tasks.deletedAt, parentTaskId: tasks.parentTaskId, archivedAt: projects.archivedAt, projectId: tasks.projectId })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId), visibleProjects(ws, { archived: true })))
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), isNotNull(tasks.deletedAt)))
      .for("update", { of: tasks });
    if (!task) return { ok: false, error: "That task is not in the Trash." } as const;
    if (task.archivedAt) return { ok: false, error: "Its project is archived. Restore the project first." } as const;
    if (task.parentTaskId !== null) {
      const [live] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, task.parentTaskId), eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt)));
      if (!live) return { ok: false, error: "Restore its parent task first." } as const;
    }
    await tx
      .update(tasks)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(
        and(
          eq(tasks.workspaceId, ws.id),
          or(eq(tasks.id, task.id), and(eq(tasks.parentTaskId, task.id), eq(tasks.deletedAt, task.deletedAt!), ne(tasks.id, task.id))),
        ),
      );
    await recordTaskActivity(tx, ws, task.id, "task.restored");
    return { ok: true } as const;
  });
}

/** Brings a deleted project back (Owner and Admin only). If it was archived before it was deleted, it returns archived. */
export async function restoreProject(ws: WorkspaceContext, projectUuid: string): Promise<RestoreResult> {
  if (!canDeleteProject(ws.role)) return { ok: false, error: "Only an Owner or Admin can restore a project." };
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.uuid, projectUuid), eq(projects.workspaceId, ws.id), isNotNull(projects.deletedAt)))
      .for("update");
    if (!project) return { ok: false, error: "That project is not in the Trash." } as const;
    await tx.update(projects).set({ deletedAt: null, updatedAt: new Date() }).where(eq(projects.id, project.id));
    await recordProjectActivity(tx, ws, project.id, "project.restored", { project: project.name });
    return { ok: true } as const;
  });
}
