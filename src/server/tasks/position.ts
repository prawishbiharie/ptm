import "server-only";
import { eq } from "drizzle-orm";
import type { db } from "@/server/db";
import { tasks } from "@/server/db/schema";

type Tx = Pick<typeof db, "update">;

/** Neighbors closer than this are renumbered instead of split again. */
const MIN_GAP = 1e-6;
const STEP = 1000;

/**
 * The position for a task that goes at `index` among `siblings` (the list as it is without that task, in
 * display order). It is the midpoint between its neighbors, so only the one task changes; when the
 * neighbors have no room left, the siblings are renumbered and a slot is left for the task.
 */
export async function positionAt(tx: Tx, siblings: Array<{ id: number; position: number }>, index: number): Promise<number> {
  const previous = siblings[index - 1];
  const next = siblings[index];
  if (previous && next) {
    if (next.position - previous.position >= MIN_GAP) return (previous.position + next.position) / 2;
    for (const [i, t] of siblings.entries()) {
      await tx
        .update(tasks)
        .set({ position: (i < index ? i + 1 : i + 2) * STEP })
        .where(eq(tasks.id, t.id));
    }
    return (index + 1) * STEP;
  }
  if (previous) return previous.position + STEP;
  if (next) return next.position - STEP;
  return STEP;
}
