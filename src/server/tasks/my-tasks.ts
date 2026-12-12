import "server-only";
import { cache } from "react";
import { and, asc, count, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { myDay, projects, statuses, taskAssignees, tasks, workspaceMembers } from "@/server/db/schema";
import { addDays } from "@/lib/dates";
import type { Priority } from "@/lib/task-fields";
import { visibleProjects } from "@/server/projects/queries";
import type { Recurrence } from "@/lib/recurrence";
import { countSubtasks, parseRecurrence } from "./queries";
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
  /** The parent task when this is a subtask assigned to the member. */
  parent: { key: string; title: string } | null;
  /** Subtasks of this task that are still open; completing the task asks first when above zero. */
  subtaskOpen: number;
  /** How the task repeats, or null. */
  recurrence: Recurrence | null;
  /** The day this task is planned for in My Day ("YYYY-MM-DD"), or null when it is not on the member's list. */
  planDate: string | null;
  /** Order inside the planned day. */
  planPosition: number;
};

const parentTask = alias(tasks, "parent_task");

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
      id: tasks.id,
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      category: statuses.category,
      projectUuid: projects.uuid,
      projectName: projects.name,
      projectKey: projects.key,
      parentNumber: parentTask.number,
      parentTitle: parentTask.title,
      recurrence: tasks.recurrence,
      planDate: myDay.planDate,
      planPosition: myDay.position,
    })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .leftJoin(parentTask, eq(parentTask.id, tasks.parentTaskId))
    .leftJoin(myDay, and(eq(myDay.taskId, tasks.id), eq(myDay.workspaceId, ws.id), eq(myDay.memberId, ws.memberId)))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        // Assigned to the member, or put on their My Day by hand.
        or(await assignedToMe(ws), isNotNull(myDay.id)),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        ne(statuses.category, "canceled"),
        or(ne(statuses.category, "done"), gte(tasks.completedAt, since)),
      ),
    )
    .orderBy(sql`${tasks.dueAt} asc nulls last`, asc(tasks.position), asc(tasks.id));

  const subtaskCounts = await countSubtasks(
    ws,
    rows.map((r) => r.id),
  );

  return rows.map((r) => ({
    uuid: r.uuid,
    key: `${r.projectKey}-${r.number}`,
    title: r.title,
    priority: r.priority,
    dueDate: r.dueAt ? r.dueAt.toISOString().slice(0, 10) : null,
    done: r.category === "done",
    project: { uuid: r.projectUuid, name: r.projectName },
    parent: r.parentNumber && r.parentTitle ? { key: `${r.projectKey}-${r.parentNumber}`, title: r.parentTitle } : null,
    subtaskOpen: subtaskCounts.get(r.id)?.open ?? 0,
    recurrence: parseRecurrence(r.recurrence),
    planDate: r.planDate,
    planPosition: r.planPosition ?? 0,
  }));
}

/** How many open tasks of the member are due on one calendar day. */
export type DueCount = { date: string; count: number };

/**
 * The open tasks assigned to the member (in projects they can see) that are due up to tomorrow,
 * as a count per due day: the sidebar's My Tasks number. `today` is the member's own date (see
 * getToday). The browser adds up the days that are "today or earlier" itself (see MyTasksCount),
 * so a page left open past midnight still counts right; tomorrow is included for that reason.
 * Done and canceled tasks do not count.
 */
export async function listMyTaskDueCounts(ws: WorkspaceContext, today: string): Promise<DueCount[]> {
  const day = sql<string>`to_char(${tasks.dueAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  return db
    .select({ date: day, count: count() })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        await assignedToMe(ws),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        inArray(statuses.category, ["not_started", "active"]),
        isNotNull(tasks.dueAt),
        sql`${day} <= ${addDays(today, 1)}`,
      ),
    )
    .groupBy(day);
}

/** The Workspace has exactly one active member: solo use. */
export const isSoloWorkspace = cache(async (ws: WorkspaceContext): Promise<boolean> => {
  const [row] = await db
    .select({ n: count() })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)));
  return (row?.n ?? 0) <= 1;
});

/**
 * The task has the signed-in member among its assignees. In a Workspace of one, a task nobody is assigned to is
 * yours too: there is no one else it could be for, and My Tasks and the Calendar would otherwise stay empty.
 */
export async function assignedToMe(ws: WorkspaceContext) {
  const mine = sql`exists (select 1 from ${taskAssignees} where ${taskAssignees.taskId} = ${tasks.id} and ${taskAssignees.workspaceId} = ${ws.id} and ${taskAssignees.memberId} = ${ws.memberId})`;
  if (!(await isSoloWorkspace(ws))) return mine;
  return sql`(${mine} or not exists (select 1 from ${taskAssignees} where ${taskAssignees.taskId} = ${tasks.id} and ${taskAssignees.workspaceId} = ${ws.id}))`;
}

/** The public id of the project a task (or subtask) lives in, when the member can open that project; else null. */
export async function findTaskProjectUuid(ws: WorkspaceContext, taskUuid: string): Promise<string | null> {
  const [row] = await db
    .select({ projectUuid: projects.uuid })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt)));
  return row?.projectUuid ?? null;
}
