import "server-only";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import { recordStatusChange } from "@/server/activity/log";
import { assertCanComplete } from "./open-subtasks";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** Neighbors closer than this are renumbered instead of split again. */
const MIN_GAP = 1e-6;
const STEP = 1000;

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
      .select({ id: tasks.id, completedAt: tasks.completedAt, statusId: tasks.statusId })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    const [status] = await tx
      .select({ category: statuses.category })
      .from(statuses)
      .where(and(eq(statuses.id, target.statusId), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
    if (!status) return false;
    await assertCanComplete(tx, ws, { id: task.id, statusId: task.statusId }, status.category, confirmOpenSubtasks);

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
    const previous = column[index - 1];
    const next = column[index];

    let position: number;
    if (previous && next) {
      position = (previous.position + next.position) / 2;
      if (next.position - previous.position < MIN_GAP) {
        // No room between the neighbors: space the whole column out again, leaving a slot for the task.
        for (const [i, t] of column.entries()) {
          await tx
            .update(tasks)
            .set({ position: (i < index ? i + 1 : i + 2) * STEP })
            .where(eq(tasks.id, t.id));
        }
        position = (index + 1) * STEP;
      }
    } else if (previous) position = previous.position + STEP;
    else if (next) position = next.position - STEP;
    else position = STEP;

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
