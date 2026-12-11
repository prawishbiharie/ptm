import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks } from "@/server/db/schema";
import { rearmReminders } from "@/server/reminders/reminders";
import { recordTaskActivity } from "@/server/activity/log";
import { nextDue } from "@/lib/recurrence";
import { parseRecurrence } from "./queries";
import { getToday } from "@/server/time/today";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Whether completing this task would repeat it: it has a readable rule and a due date. */
export function repeats(task: { dueAt: Date | null; recurrence: unknown }) {
  return !!task.dueAt && parseRecurrence(task.recurrence) !== null;
}

/**
 * Completing a repeating task does not close it: its due date moves to the next one, it goes back to the project's
 * default status, its subtasks are reopened, and the history says so. Returns false (and changes nothing) when the task
 * does not repeat or the repetition has ended (past its end date, or the last time of a set count); the caller then
 * completes it like any other task.
 */
export async function recurOnComplete(
  tx: Transaction,
  ws: WorkspaceContext,
  task: { id: number; projectId: number; dueAt: Date | null; recurrence: unknown },
): Promise<boolean> {
  const rule = parseRecurrence(task.recurrence);
  if (!rule || !task.dueAt) return false;
  const due = task.dueAt.toISOString().slice(0, 10);
  const next = nextDue(rule, due, await getToday());
  if (!next) return false;

  const [open] = await tx
    .select({ id: statuses.id })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, task.projectId), eq(statuses.isDefault, true)));
  if (!open) return false;

  await tx
    .update(tasks)
    .set({ dueAt: new Date(`${next}T00:00:00Z`), dueHasTime: false, statusId: open.id, completedAt: null, recurrence: { ...rule, done: rule.done + 1 } })
    .where(eq(tasks.id, task.id));
  // The checklist starts over with the task.
  await tx
    .update(tasks)
    .set({ statusId: open.id, completedAt: null })
    .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.parentTaskId, task.id), isNull(tasks.deletedAt), ne(tasks.statusId, open.id)));
  await recordTaskActivity(tx, ws, task.id, "task.recurred", { from: due, to: next });
  // Date-based reminders are armed again for the next round.
  await rearmReminders(tx, ws, task.id, next);
  return true;
}
