import "server-only";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import type { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Tx = Pick<typeof db, "select">;

/** Thrown when a task would be marked Done while subtasks are open and the caller has not confirmed. Nothing was written. */
export class OpenSubtasksError extends Error {
  constructor(readonly count: number) {
    super(`The task has ${count} open subtasks.`);
  }
}

/**
 * The rule behind the "Mark as done with open subtasks?" question, kept on the server so no client can skip it: a task
 * cannot enter a Done status while subtasks are still open (not started or active) unless `confirmed` is true. Moving a task
 * that is already Done, or into any other status, is never held up. Call it before writing anything.
 */
export async function assertCanComplete(
  tx: Tx,
  ws: WorkspaceContext,
  task: { id: number; statusId: number },
  targetCategory: string,
  confirmed: boolean,
) {
  if (confirmed || targetCategory !== "done") return;

  const [current] = await tx.select({ category: statuses.category }).from(statuses).where(eq(statuses.id, task.statusId));
  if (current?.category === "done") return;

  const [row] = await tx
    .select({ open: count() })
    .from(tasks)
    .innerJoin(statuses, eq(statuses.id, tasks.statusId))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        eq(tasks.parentTaskId, task.id),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        inArray(statuses.category, ["not_started", "active"]),
      ),
    );
  if (row && row.open > 0) throw new OpenSubtasksError(row.open);
}
