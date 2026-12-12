import "server-only";
import { and, asc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { projectMembers, projects, statuses, taskAssignees, tasks, workspaceMembers } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type MoveToProjectResult = { ok: true; key: string } | { ok: false; error: string };

/**
 * Moves a top-level task, with its subtasks, to another project of the Workspace (the caller has checked the member may use
 * both). The task gets the next numbers of the new project, so its key changes (SUP-6 becomes WEB-120); comments, history, labels
 * (Workspace-wide), reminders and My Day entries stay with it. Each status maps to the status with the same name and category in
 * the new project, else to the first status of its category, so a closed task stays closed. The section and phase are dropped (sections belong
 * to a project) and the task goes to the end of the new project's list. In a private project, people who cannot open it are taken
 * off the task. Subtasks cannot be moved on their own.
 */
export async function moveTaskToProject(ws: WorkspaceContext, fromProjectId: number, toProjectId: number, taskUuid: string): Promise<MoveToProjectResult> {
  if (fromProjectId === toProjectId) return { ok: false, error: "The task is already in that project." };

  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, number: tasks.number, parentTaskId: tasks.parentTaskId, statusId: tasks.statusId })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, fromProjectId), isNull(tasks.deletedAt)));
    if (!task) return { ok: false as const, error: "That task no longer exists." };
    if (task.parentTaskId) return { ok: false as const, error: "A subtask moves with its task." };

    const subtasks = await tx
      .select({ id: tasks.id, statusId: tasks.statusId })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.parentTaskId, task.id)))
      .orderBy(asc(tasks.number));
    const rows = [task, ...subtasks];

    const [from] = await tx.select({ key: projects.key, name: projects.name }).from(projects).where(and(eq(projects.id, fromProjectId), eq(projects.workspaceId, ws.id)));
    // Reserves one number per moved row from the new project's counter.
    const [target] = await tx
      .update(projects)
      .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + ${rows.length}` })
      .where(and(eq(projects.id, toProjectId), eq(projects.workspaceId, ws.id), isNull(projects.deletedAt), isNull(projects.archivedAt)))
      .returning({ first: sql<number>`${projects.nextTaskNumber} - ${rows.length}`, key: projects.key, name: projects.name, isPrivate: projects.isPrivate });
    if (!from || !target) return { ok: false as const, error: "That project is not available." };

    // Old status -> status of the new project.
    const oldIds = [...new Set(rows.map((r) => r.statusId))];
    const oldStatuses = await tx
      .select({ id: statuses.id, name: statuses.name, category: statuses.category })
      .from(statuses)
      .where(and(eq(statuses.workspaceId, ws.id), inArray(statuses.id, oldIds)));
    const newStatuses = await tx
      .select({ id: statuses.id, name: statuses.name, category: statuses.category })
      .from(statuses)
      .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, toProjectId)))
      .orderBy(asc(statuses.position), asc(statuses.id));
    const mapStatus = (oldId: number) => {
      const old = oldStatuses.find((s) => s.id === oldId)!;
      const match =
        newStatuses.find((s) => s.category === old.category && s.name.toLowerCase() === old.name.toLowerCase()) ?? newStatuses.find((s) => s.category === old.category);
      if (!match) throw new Error("The new project has no status in this category");
      return match.id;
    };

    const [last] = await tx
      .select({ position: max(tasks.position) })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.projectId, toProjectId), isNull(tasks.parentTaskId)));

    // One statement for the task and its subtasks: the foreign keys that tie a subtask to its parent's project are checked at its end.
    const values = rows.map((r, i) => sql`(${r.id}::bigint, ${target.first + i}::int, ${mapStatus(r.statusId)}::bigint, ${i === 0 ? (last?.position ?? 0) + 1000 : null}::double precision)`);
    await tx.execute(sql`
      update tasks t
      set project_id = ${toProjectId}, number = v.number, status_id = v.status_id, section_id = null, phase_id = null, position = coalesce(v.position, t.position), updated_at = now()
      from (values ${sql.join(values, sql`, `)}) as v(id, number, status_id, position)
      where t.id = v.id and t.workspace_id = ${ws.id}
    `);

    if (target.isPrivate) {
      const people = await tx
        .select({ memberId: taskAssignees.memberId, role: workspaceMembers.role })
        .from(taskAssignees)
        .innerJoin(workspaceMembers, eq(workspaceMembers.id, taskAssignees.memberId))
        .where(and(eq(taskAssignees.workspaceId, ws.id), inArray(taskAssignees.taskId, rows.map((r) => r.id))));
      const members = await tx
        .select({ id: projectMembers.workspaceMemberId })
        .from(projectMembers)
        .where(and(eq(projectMembers.workspaceId, ws.id), eq(projectMembers.projectId, toProjectId)));
      const allowed = new Set(members.map((m) => m.id));
      const drop = people.filter((p) => p.role !== "owner" && p.role !== "admin" && !allowed.has(p.memberId)).map((p) => p.memberId);
      if (drop.length > 0) {
        await tx
          .delete(taskAssignees)
          .where(and(eq(taskAssignees.workspaceId, ws.id), inArray(taskAssignees.taskId, rows.map((r) => r.id)), inArray(taskAssignees.memberId, drop)));
      }
    }

    await recordTaskActivity(tx, ws, task.id, "task.moved", { from: `${from.key}-${task.number}`, to: `${target.key}-${target.first}`, fromProject: from.name, toProject: target.name });
    return { ok: true as const, key: `${target.key}-${target.first}` };
  });
}
