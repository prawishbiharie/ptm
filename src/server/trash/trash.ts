import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { activityLog, projects, tasks, users, workspaceMembers } from "@/server/db/schema";
import { canDeleteProject, canEditProject } from "@/lib/roles";
import { recordProjectActivity, recordTaskActivity, recordWorkspaceActivity } from "@/server/activity/log";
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

export type PurgeResult = { ok: true; tasks: number; projects: number } | { ok: false; error: string };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Erases the given tasks (with their comments, labels, assignees, reminders, My Day entries, notifications and history)
 * and projects (with their phases, sections, statuses and members) for good. The same steps as `scripts/purge.mjs`, which
 * does it for items older than 30 days; keep the two in step. Subtasks of an erased task go with it. Returns how many
 * tasks (subtasks included) were erased.
 */
async function eraseRows(tx: Tx, ws: WorkspaceContext, taskIds: number[], projectIds: number[]): Promise<number> {
  // Everything in an erased project goes, and every subtask of an erased task.
  if (projectIds.length > 0) {
    const inProjects = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, ws.id), inArray(tasks.projectId, projectIds)));
    taskIds = [...taskIds, ...inProjects.map((t) => t.id)];
  }
  if (taskIds.length > 0) {
    const subtasks = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, ws.id), inArray(tasks.parentTaskId, taskIds)));
    taskIds = [...taskIds, ...subtasks.map((t) => t.id)];
  }
  taskIds = [...new Set(taskIds)];
  const list = (ids: number[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);
  const w = ws.id;

  if (taskIds.length > 0) {
    const t = list(taskIds);
    await tx.execute(sql`delete from notifications where workspace_id = ${w} and (task_id in (${t}) or comment_id in (select id from comments where task_id in (${t})))`);
    await tx.execute(sql`delete from comments where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from task_labels where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from task_assignees where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from task_reminders where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from my_day where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from task_key_aliases where workspace_id = ${w} and task_id in (${t})`);
    await tx.execute(sql`delete from activity_log where workspace_id = ${w} and entity_type = 'task' and entity_id in (${t})`);
    await tx.execute(sql`delete from tasks where workspace_id = ${w} and id in (${t}) and parent_task_id is not null`);
    await tx.execute(sql`delete from tasks where workspace_id = ${w} and id in (${t})`);
  }
  if (projectIds.length > 0) {
    const p = list(projectIds);
    await tx.execute(sql`delete from activity_log where workspace_id = ${w} and entity_type = 'project' and entity_id in (${p})`);
    await tx.execute(sql`delete from phases where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from sections where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from statuses where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from project_key_aliases where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from project_members where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from project_user_state where workspace_id = ${w} and project_id in (${p})`);
    await tx.execute(sql`delete from projects where workspace_id = ${w} and id in (${p})`);
  }
  return taskIds.length;
}

/** Erases one task from the Trash for good, with the subtasks under it. It cannot be undone. */
export async function deleteTaskForever(ws: WorkspaceContext, taskUuid: string): Promise<PurgeResult> {
  if (!canEditProject(ws.role)) return { ok: false, error: "You do not have access to delete tasks." };
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, title: tasks.title, number: tasks.number, projectKey: projects.key })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId), visibleProjects(ws, { archived: true })))
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), isNotNull(tasks.deletedAt)))
      .for("update", { of: tasks });
    if (!task) return { ok: false, error: "That task is not in the Trash." } as const;
    const count = await eraseRows(tx, ws, [task.id], []);
    await recordWorkspaceActivity(tx, ws, "trash.item_deleted", { kind: "task", name: `${task.projectKey}-${task.number} ${task.title}`.slice(0, 200) });
    return { ok: true, tasks: count, projects: 0 } as const;
  });
}

/** Erases one deleted project from the Trash for good, with everything in it (Owner and Admin only). It cannot be undone. */
export async function deleteProjectForever(ws: WorkspaceContext, projectUuid: string): Promise<PurgeResult> {
  if (!canDeleteProject(ws.role)) return { ok: false, error: "Only an Owner or Admin can delete a project for good." };
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(and(eq(projects.uuid, projectUuid), eq(projects.workspaceId, ws.id), isNotNull(projects.deletedAt)))
      .for("update");
    if (!project) return { ok: false, error: "That project is not in the Trash." } as const;
    const count = await eraseRows(tx, ws, [], [project.id]);
    await recordWorkspaceActivity(tx, ws, "trash.item_deleted", { kind: "project", name: project.name });
    return { ok: true, tasks: count, projects: 1 } as const;
  });
}

/**
 * Erases everything the member can see in the Trash for good: every deleted task, and (Owners and Admins) every deleted
 * project with its tasks. Not limited to the 200 the page lists. It cannot be undone.
 */
export async function emptyTrash(ws: WorkspaceContext): Promise<PurgeResult> {
  if (!canEditProject(ws.role)) return { ok: false, error: "You do not have access to the Trash." };
  return db.transaction(async (tx) => {
    const taskRows = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, tasks.workspaceId), visibleProjects(ws, { archived: true })))
      .where(and(eq(tasks.workspaceId, ws.id), isNotNull(tasks.deletedAt)))
      .for("update", { of: tasks });
    const projectRows = canDeleteProject(ws.role)
      ? await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, ws.id), isNotNull(projects.deletedAt))).for("update")
      : [];
    if (taskRows.length === 0 && projectRows.length === 0) return { ok: true, tasks: 0, projects: 0 } as const;
    const count = await eraseRows(tx, ws, taskRows.map((t) => t.id), projectRows.map((p) => p.id));
    await recordWorkspaceActivity(tx, ws, "trash.emptied", { tasks: count, projects: projectRows.length });
    return { ok: true, tasks: count, projects: projectRows.length } as const;
  });
}
