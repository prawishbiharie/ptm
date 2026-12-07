import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import { recordStatusChange } from "@/server/activity/log";
import { assertCanComplete } from "./open-subtasks";
import type { WorkspaceContext } from "@/server/workspaces/context";

/**
 * Completes a task (moves it to the project's first Done status) or reopens it (back to the
 * default status). `completed_at` is set on entering a Done status and cleared on leaving.
 * Returns false when the task does not exist in this project. Completing a task that has open subtasks throws
 * OpenSubtasksError unless `confirmOpenSubtasks` is true.
 */
export async function setTaskDone(ws: WorkspaceContext, projectId: number, taskUuid: string, done: boolean, confirmOpenSubtasks = false) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, projectId: tasks.projectId, statusId: tasks.statusId })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    const [target] = await tx
      .select({ id: statuses.id })
      .from(statuses)
      .where(
        and(
          eq(statuses.workspaceId, ws.id),
          eq(statuses.projectId, task.projectId),
          done ? eq(statuses.category, "done") : eq(statuses.isDefault, true),
        ),
      )
      .orderBy(asc(statuses.position))
      .limit(1);
    if (!target) return false;
    if (done) await assertCanComplete(tx, ws, { id: task.id, statusId: task.statusId }, "done", confirmOpenSubtasks);

    await tx
      .update(tasks)
      .set({ statusId: target.id, completedAt: done ? new Date() : null })
      .where(eq(tasks.id, task.id));
    await recordStatusChange(tx, ws, task.id, task.statusId, target.id);
    return true;
  });
}
