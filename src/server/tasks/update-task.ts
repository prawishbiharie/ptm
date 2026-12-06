import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import type { RichText } from "@/lib/rich-text";
import type { Priority } from "@/lib/task-fields";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** The fields the task panel can change. Missing means unchanged; `null` clears due date and assignee. */
export type TaskPatch = {
  title?: string;
  /** The rich-text description, or null to clear it. */
  description?: RichText | null;
  priority?: Priority;
  /** Calendar day ("YYYY-MM-DD") or null. Stored as UTC midnight with no time part. */
  dueDate?: string | null;
  /** Internal ids: the caller has already resolved public ids inside this Workspace and project. */
  statusId?: number;
  assigneeMemberId?: number | null;
};

/**
 * Changes a task of a project. Moving it into a Done status sets `completed_at` (kept if it was
 * already done) and moving it out clears it. Returns false when the task is not in this project.
 */
export async function updateTask(ws: WorkspaceContext, projectId: number, taskUuid: string, patch: TaskPatch) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, completedAt: tasks.completedAt })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    const set: Partial<typeof tasks.$inferInsert> = {};
    if (patch.title !== undefined) set.title = patch.title;
    if (patch.description !== undefined) set.description = patch.description;
    if (patch.priority !== undefined) set.priority = patch.priority;
    if (patch.assigneeMemberId !== undefined) set.assigneeMemberId = patch.assigneeMemberId;
    if (patch.dueDate !== undefined) {
      set.dueAt = patch.dueDate ? new Date(`${patch.dueDate}T00:00:00Z`) : null;
      set.dueHasTime = false;
    }
    if (patch.statusId !== undefined) {
      const [status] = await tx
        .select({ category: statuses.category })
        .from(statuses)
        .where(and(eq(statuses.id, patch.statusId), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
      if (!status) return false;
      set.statusId = patch.statusId;
      set.completedAt = status.category === "done" ? (task.completedAt ?? new Date()) : null;
    }

    if (Object.keys(set).length > 0) await tx.update(tasks).set(set).where(eq(tasks.id, task.id));
    return true;
  });
}

/** Soft-deletes a task and its subtasks: they leave every view but stay in the database. */
export async function deleteTask(ws: WorkspaceContext, projectId: number, taskUuid: string) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    await tx
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(and(eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt), or(eq(tasks.id, task.id), eq(tasks.parentTaskId, task.id))));
    return true;
  });
}
