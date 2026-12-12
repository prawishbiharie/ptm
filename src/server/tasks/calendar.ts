import "server-only";
import { and, asc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { projects, statuses, tasks } from "@/server/db/schema";
import { addDays } from "@/lib/dates";
import type { Priority } from "@/lib/task-fields";
import { visibleProjects } from "@/server/projects/queries";
import { assignedToMe } from "./my-tasks";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** One task on the Calendar: only what a day cell and a drag need. Public ids only. */
export type CalendarTask = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  priority: Priority;
  /** Calendar day ("YYYY-MM-DD"). */
  dueDate: string;
  done: boolean;
  /** A subtask of another task (its parent may be due on another day). */
  isSubtask: boolean;
  project: { uuid: string; name: string };
};

/** The most tasks one page of the Calendar loads; a month with more says so. */
export const CALENDAR_LIMIT = 500;

/**
 * Tasks due from `from` to `to` (both "YYYY-MM-DD", inclusive) in projects the member can see: their own, or
 * everyone's. Canceled, deleted and archived tasks are left out. Soonest first, then in project order.
 */
export async function listCalendarTasks(ws: WorkspaceContext, from: string, to: string, mine: boolean): Promise<{ tasks: CalendarTask[]; truncated: boolean }> {
  const rows = await db
    .select({
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      parentTaskId: tasks.parentTaskId,
      category: statuses.category,
      projectUuid: projects.uuid,
      projectName: projects.name,
      projectKey: projects.key,
    })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        ne(statuses.category, "canceled"),
        gte(tasks.dueAt, new Date(`${from}T00:00:00Z`)),
        lt(tasks.dueAt, new Date(`${addDays(to, 1)}T00:00:00Z`)),
        mine ? await assignedToMe(ws) : undefined,
      ),
    )
    .orderBy(asc(tasks.dueAt), asc(tasks.position), asc(tasks.id))
    .limit(CALENDAR_LIMIT + 1);

  const truncated = rows.length > CALENDAR_LIMIT;
  return {
    truncated,
    tasks: rows.slice(0, CALENDAR_LIMIT).map((r) => ({
      uuid: r.uuid,
      key: `${r.projectKey}-${r.number}`,
      title: r.title,
      priority: r.priority,
      dueDate: r.dueAt!.toISOString().slice(0, 10),
      done: r.category === "done",
      isSubtask: r.parentTaskId !== null,
      project: { uuid: r.projectUuid, name: r.projectName },
    })),
  };
}
