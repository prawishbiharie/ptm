import "server-only";
import { and, eq, isNull, max, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { phases, projects, sections, statuses, tasks } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import { changeTaskAssignees } from "./assignees";
import { queueNotificationEmails } from "@/server/notifications/email";
import { describeRecurrence, type Recurrence } from "@/lib/recurrence";
import type { Priority } from "@/lib/task-fields";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type NewTask = {
  projectId: number;
  title: string;
  priority?: Priority;
  /** Calendar day ("YYYY-MM-DD"). Stored as UTC midnight with `dueHasTime` false. */
  dueDate?: string | null;
  /** How the task repeats (needs `dueDate`). */
  recurrence?: Recurrence | null;
  /** Internal ids of active members of this Workspace (the caller has checked them). */
  assigneeMemberIds?: number[];
  /** Internal id of one of the project's statuses; the project's default status when omitted. */
  statusId?: number;
  /** Internal id of one of the project's sections; the caller has checked it. Top-level tasks only. */
  sectionId?: number | null;
  /** Internal id of one of the project's phases; the caller has checked it. Top-level tasks only. */
  phaseId?: number | null;
  /** Internal id of the parent task, making this a subtask. The caller has checked it is a live top-level task of the project. */
  parentTaskId?: number;
};

/**
 * Creates a task (or a subtask, with `parentTaskId`) at the end of its project's list (or of its parent's subtasks), in the given status or else the project's default.
 * The task number comes from the project's counter, incremented in the same transaction.
 * The caller has already checked that the member may use the project.
 */
export async function createTask(ws: WorkspaceContext, input: NewTask) {
  const created = await db.transaction(async (tx) => {
    const [project] = await tx
      .update(projects)
      .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + 1` })
      .where(and(eq(projects.id, input.projectId), eq(projects.workspaceId, ws.id)))
      .returning({ number: sql<number>`${projects.nextTaskNumber} - 1`, key: projects.key });
    if (!project) throw new Error("Project not found in this Workspace");

    const [status] = await tx
      .select({ id: statuses.id, category: statuses.category })
      .from(statuses)
      .where(
        and(
          eq(statuses.workspaceId, ws.id),
          eq(statuses.projectId, input.projectId),
          input.statusId ? eq(statuses.id, input.statusId) : eq(statuses.isDefault, true),
        ),
      );
    if (!status) throw new Error(input.statusId ? "Status not found in this project" : "Project has no default status");

    const [last] = await tx
      .select({ position: max(tasks.position) })
      .from(tasks)
      .where(
        and(
          eq(tasks.workspaceId, ws.id),
          eq(tasks.projectId, input.projectId),
          input.parentTaskId ? eq(tasks.parentTaskId, input.parentTaskId) : isNull(tasks.parentTaskId),
        ),
      );

    const [task] = await tx
      .insert(tasks)
      .values({
        workspaceId: ws.id,
        projectId: input.projectId,
        number: project.number,
        parentTaskId: input.parentTaskId ?? null,
        sectionId: input.parentTaskId ? null : (input.sectionId ?? null),
        phaseId: input.parentTaskId ? null : (input.phaseId ?? null),
        statusId: status.id,
        completedAt: status.category === "done" ? new Date() : null,
        title: input.title,
        priority: input.priority ?? "none",
        dueAt: input.dueDate ? new Date(`${input.dueDate}T00:00:00Z`) : null,
        dueHasTime: false,
        recurrence: input.dueDate ? (input.recurrence ?? null) : null,
        position: (last?.position ?? 0) + 1000,
        createdByMemberId: ws.memberId,
      })
      .returning({ id: tasks.id, uuid: tasks.uuid, number: tasks.number });

    await recordTaskActivity(tx, ws, task.id, "task.created");
    // What was chosen while creating it is in the history too, in the same words as a later change.
    if (input.dueDate) {
      await recordTaskActivity(tx, ws, task.id, "task.due_changed", { from: null, to: input.dueDate });
      if (input.recurrence) await recordTaskActivity(tx, ws, task.id, "task.repeat_changed", { to: describeRecurrence(input.recurrence, input.dueDate) });
    }
    if (input.priority && input.priority !== "none") {
      await recordTaskActivity(tx, ws, task.id, "task.priority_changed", { from: "none", to: input.priority });
    }
    if (!input.parentTaskId && input.sectionId) {
      const [section] = await tx.select({ name: sections.name }).from(sections).where(and(eq(sections.id, input.sectionId), eq(sections.workspaceId, ws.id)));
      if (section) await recordTaskActivity(tx, ws, task.id, "task.section_changed", { from: null, to: section.name });
    }
    if (!input.parentTaskId && input.phaseId) {
      const [phase] = await tx.select({ name: phases.name }).from(phases).where(and(eq(phases.id, input.phaseId), eq(phases.workspaceId, ws.id)));
      if (phase) await recordTaskActivity(tx, ws, task.id, "task.phase_changed", { from: null, to: phase.name });
    }
    const assigned = input.assigneeMemberIds?.length
      ? await changeTaskAssignees(tx, ws, { id: task.id, projectId: input.projectId }, { add: input.assigneeMemberIds, remove: [] })
      : false;
    if (input.parentTaskId) {
      await recordTaskActivity(tx, ws, input.parentTaskId, "task.subtask_added", { key: `${project.key}-${task.number}`, title: input.title });
    }
    return { task, assigned };
  });
  // After the commit, so the notice exists when the emailer looks for it.
  if (created.assigned) await queueNotificationEmails(ws.id);
  return created.task;
}
