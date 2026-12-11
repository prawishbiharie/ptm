import "server-only";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import { recordStatusChange } from "@/server/activity/log";
import { recurOnComplete } from "./recur";
import { assertCanComplete } from "./open-subtasks";
import { positionAt } from "./position";
import type { WorkspaceContext } from "@/server/workspaces/context";

/**
 * Puts a task into a status column of its project, right above `beforeTaskUuid`, or at the end
 * of the column when that is null. The new position is the midpoint between its neighbors, so
 * only this one row changes; when the neighbors have no room left, the column is renumbered.
 * Entering a Done status sets `completed_at` (kept if already done) and leaving clears it.
 * Returns false when the task, the status or the anchor task is not in this project. Moving into Done with open
 * subtasks throws OpenSubtasksError unless `confirmOpenSubtasks` is true.
 */
export async function moveTask(
  ws: WorkspaceContext,
  projectId: number,
  taskUuid: string,
  target: { statusId: number; beforeTaskUuid: string | null },
  confirmOpenSubtasks = false,
) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, projectId: tasks.projectId, completedAt: tasks.completedAt, statusId: tasks.statusId, dueAt: tasks.dueAt, recurrence: tasks.recurrence })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    const [status] = await tx
      .select({ category: statuses.category })
      .from(statuses)
      .where(and(eq(statuses.id, target.statusId), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
    if (!status) return false;
    await assertCanComplete(tx, ws, { id: task.id, statusId: task.statusId }, status.category, confirmOpenSubtasks);
    // Dropping a repeating task into Done starts its next round instead.
    if (status.category === "done" && !task.completedAt && (await recurOnComplete(tx, ws, task))) return true;

    // The column as it is without the moved task, in display order.
    const column = await tx
      .select({ id: tasks.id, uuid: tasks.uuid, position: tasks.position })
      .from(tasks)
      .where(
        and(
          eq(tasks.workspaceId, ws.id),
          eq(tasks.projectId, projectId),
          eq(tasks.statusId, target.statusId),
          ne(tasks.id, task.id),
          isNull(tasks.parentTaskId),
          isNull(tasks.deletedAt),
          isNull(tasks.archivedAt),
        ),
      )
      .orderBy(asc(tasks.position), asc(tasks.id));

    let index = column.length;
    if (target.beforeTaskUuid) {
      index = column.findIndex((t) => t.uuid === target.beforeTaskUuid);
      if (index < 0) return false;
    }
    const position = await positionAt(tx, column, index);

    await tx
      .update(tasks)
      .set({
        statusId: target.statusId,
        position,
        completedAt: status.category === "done" ? (task.completedAt ?? new Date()) : null,
      })
      .where(eq(tasks.id, task.id));
    await recordStatusChange(tx, ws, task.id, task.statusId, target.statusId);
    return true;
  });
}
