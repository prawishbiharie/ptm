import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { myDay, projects, tasks } from "@/server/db/schema";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** The most tasks one member can plan for a day; a guard, far above what anyone plans by hand. */
export const MAX_MY_DAY = 200;

/** A task the member may open: in this Workspace, not deleted or archived, in a project they can see. Returns its id. */
async function findVisibleTaskId(ws: WorkspaceContext, taskUuid: string): Promise<number | null> {
  const [row] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), visibleProjects(ws)))
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt), isNull(tasks.archivedAt)));
  return row?.id ?? null;
}

/** Puts a task on the member's list for `date` (last place), or moves it there when it was planned for another day. */
export async function addToMyDay(ws: WorkspaceContext, taskUuid: string, date: string): Promise<"ok" | "missing" | "full"> {
  const taskId = await findVisibleTaskId(ws, taskUuid);
  if (!taskId) return "missing";
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(myDay)
    .where(and(eq(myDay.workspaceId, ws.id), eq(myDay.memberId, ws.memberId), eq(myDay.planDate, date)));
  if (n >= MAX_MY_DAY) return "full";
  const next = sql<number>`coalesce((select max(position) + 1 from my_day where workspace_id = ${ws.id} and member_id = ${ws.memberId} and plan_date = ${date}), 0)`;
  await db
    .insert(myDay)
    .values({ workspaceId: ws.id, memberId: ws.memberId, taskId, planDate: date, position: next })
    .onConflictDoUpdate({ target: [myDay.memberId, myDay.taskId], set: { planDate: date, position: next } });
  return "ok";
}

/** Takes a task off the member's list. The task itself is not touched. */
export async function removeFromMyDay(ws: WorkspaceContext, taskUuid: string): Promise<void> {
  await db.delete(myDay).where(
    and(
      eq(myDay.workspaceId, ws.id),
      eq(myDay.memberId, ws.memberId),
      sql`${myDay.taskId} = (select id from tasks where uuid = ${taskUuid} and workspace_id = ${ws.id})`,
    ),
  );
}

/** Stores the order of a day's list: the given tasks, in order, get positions 0, 1, 2... Only the member's own rows change. */
export async function reorderMyDay(ws: WorkspaceContext, date: string, taskUuids: string[]): Promise<void> {
  if (taskUuids.length === 0) return;
  const ordered = sql.join(taskUuids.map((uuid, i) => sql`(${uuid}::uuid, ${i}::int)`), sql`, `);
  await db.execute(sql`
    update my_day set position = v.pos
    from (values ${ordered}) as v(uuid, pos), tasks t
    where t.uuid = v.uuid and t.workspace_id = ${ws.id}
      and my_day.task_id = t.id and my_day.workspace_id = ${ws.id}
      and my_day.member_id = ${ws.memberId} and my_day.plan_date = ${date}::date`);
}

/** The day the task is planned for on the member's list, or null when it is not on it. */
export async function getMyDayDate(ws: WorkspaceContext, taskUuid: string): Promise<string | null> {
  const [row] = await db
    .select({ planDate: myDay.planDate })
    .from(myDay)
    .innerJoin(tasks, and(eq(tasks.id, myDay.taskId), eq(tasks.workspaceId, ws.id)))
    .where(and(eq(myDay.workspaceId, ws.id), eq(myDay.memberId, ws.memberId), eq(tasks.uuid, taskUuid)));
  return row?.planDate ?? null;
}
