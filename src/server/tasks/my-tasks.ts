import "server-only";
import { and, asc, eq, gte, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { projects, statuses, tasks } from "@/server/db/schema";
import type { Priority } from "@/lib/task-fields";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** A task assigned to the signed-in member, with the project it belongs to. Public ids only. */
export type MyTask = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  priority: Priority;
  /** Calendar day ("YYYY-MM-DD"), or null. */
  dueDate: string | null;
  done: boolean;
  project: { uuid: string; name: string };
};

const COMPLETED_DAYS = 30;

/**
 * The member's own tasks in a Workspace: assigned to them, in projects they can see, open ones
 * plus those completed in the last 30 days. Canceled tasks are left out. Soonest due first,
 * undated last. Which tab a task lands in depends on today's date, which only the browser knows
 * for sure, so the grouping happens on the client.
 */
export async function listMyTasks(ws: WorkspaceContext): Promise<MyTask[]> {
  const since = new Date(Date.now() - COMPLETED_DAYS * 86_400_000);
  const rows = await db
    .select({
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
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
        eq(tasks.assigneeMemberId, ws.memberId),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        ne(statuses.category, "canceled"),
        or(ne(statuses.category, "done"), gte(tasks.completedAt, since)),
      ),
    )
    .orderBy(sql`${tasks.dueAt} asc nulls last`, asc(tasks.position), asc(tasks.id));

  return rows.map((r) => ({
    uuid: r.uuid,
    key: `${r.projectKey}-${r.number}`,
    title: r.title,
    priority: r.priority,
    dueDate: r.dueAt ? r.dueAt.toISOString().slice(0, 10) : null,
    done: r.category === "done",
    project: { uuid: r.projectUuid, name: r.projectName },
  }));
}
