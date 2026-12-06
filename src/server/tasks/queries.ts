import "server-only";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks, users, workspaceMembers } from "@/server/db/schema";
import type { RichText } from "@/lib/rich-text";
import type { Priority, StatusCategory } from "@/lib/task-fields";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** A project's status, as the UI sees it (public id only). */
export type StatusSummary = {
  uuid: string;
  name: string;
  category: StatusCategory;
  isDefault: boolean;
};

/** One top-level task of a project list. Public ids only. */
export type TaskRow = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  priority: Priority;
  /** Calendar day ("YYYY-MM-DD"), or null. Date-only due dates are stored as UTC midnight. */
  dueDate: string | null;
  statusUuid: string;
  assignee: { uuid: string; name: string } | null;
  subtaskTotal: number;
  subtaskDone: number;
};

/** The project's statuses in workflow order. */
export async function listProjectStatuses(ws: WorkspaceContext, projectId: number): Promise<StatusSummary[]> {
  return db
    .select({ uuid: statuses.uuid, name: statuses.name, category: statuses.category, isDefault: statuses.isDefault })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
    .orderBy(asc(statuses.position), asc(statuses.id));
}

/** The project's top-level tasks (subtasks only show as progress counts), in manual order. */
export async function listProjectTasks(ws: WorkspaceContext, project: { id: number; key: string }): Promise<TaskRow[]> {
  const rows = await db
    .select({
      id: tasks.id,
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      statusUuid: statuses.uuid,
      assigneeUuid: workspaceMembers.uuid,
      assigneeName: users.name,
    })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .leftJoin(workspaceMembers, and(eq(workspaceMembers.id, tasks.assigneeMemberId), eq(workspaceMembers.workspaceId, tasks.workspaceId)))
    .leftJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        eq(tasks.projectId, project.id),
        isNull(tasks.parentTaskId),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
      ),
    )
    .orderBy(asc(tasks.position), asc(tasks.id));

  const subtaskCounts = await countSubtasks(
    ws,
    rows.map((r) => r.id),
  );

  return rows.map((r) => ({
    uuid: r.uuid,
    key: `${project.key}-${r.number}`,
    title: r.title,
    priority: r.priority,
    dueDate: r.dueAt ? r.dueAt.toISOString().slice(0, 10) : null,
    statusUuid: r.statusUuid,
    assignee: r.assigneeUuid && r.assigneeName ? { uuid: r.assigneeUuid, name: r.assigneeName } : null,
    subtaskTotal: subtaskCounts.get(r.id)?.total ?? 0,
    subtaskDone: subtaskCounts.get(r.id)?.done ?? 0,
  }));
}

/** The description of one task of a project, or null when it has none. Loaded only for the open task panel. */
export async function getTaskDescription(ws: WorkspaceContext, projectId: number, taskUuid: string): Promise<RichText | null> {
  const [row] = await db
    .select({ description: tasks.description })
    .from(tasks)
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
  return (row?.description as RichText | null | undefined) ?? null;
}

/** Subtask totals and done counts per parent task id. */
async function countSubtasks(ws: WorkspaceContext, parentIds: number[]) {
  const result = new Map<number, { total: number; done: number }>();
  if (parentIds.length === 0) return result;

  const rows = await db
    .select({ parentId: tasks.parentTaskId, category: statuses.category, n: count() })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .where(and(eq(tasks.workspaceId, ws.id), inArray(tasks.parentTaskId, parentIds), isNull(tasks.deletedAt), isNull(tasks.archivedAt)))
    .groupBy(tasks.parentTaskId, statuses.category);

  for (const row of rows) {
    if (row.parentId === null) continue;
    const entry = result.get(row.parentId) ?? { total: 0, done: 0 };
    entry.total += row.n;
    if (row.category === "done") entry.done += row.n;
    result.set(row.parentId, entry);
  }
  return result;
}
