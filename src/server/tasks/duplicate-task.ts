import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { taskAssignees, taskLabels, tasks, workspaceMembers } from "@/server/db/schema";
import { createTask } from "./create-task";
import type { WorkspaceContext } from "@/server/workspaces/context";

const MAX_TITLE = 500;

type Source = {
  id: number;
  title: string;
  description: unknown;
  priority: "none" | "low" | "medium" | "high" | "urgent";
  dueAt: Date | null;
  dueHasTime: boolean;
  sectionId: number | null;
  phaseId: number | null;
  parentTaskId: number | null;
};

/** The fields a copy takes over. Status (the copy starts in the default one), recurrence, reminders, My Day, comments and history are not copied. */
async function copyOne(ws: WorkspaceContext, projectId: number, source: Source, title: string, parentTaskId?: number) {
  const assignees = await db
    .select({ memberId: taskAssignees.memberId })
    .from(taskAssignees)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, taskAssignees.memberId))
    .where(and(eq(taskAssignees.workspaceId, ws.id), eq(taskAssignees.taskId, source.id), isNull(workspaceMembers.removedAt)));

  const created = await createTask(ws, {
    projectId,
    title,
    priority: source.priority,
    dueDate: source.dueAt ? source.dueAt.toISOString().slice(0, 10) : null,
    assigneeMemberIds: assignees.map((a) => a.memberId),
    sectionId: parentTaskId ? null : source.sectionId,
    phaseId: parentTaskId ? null : source.phaseId,
    parentTaskId,
  });

  // What createTask does not take: the description and a due time.
  const patch: Partial<typeof tasks.$inferInsert> = {};
  if (source.description) patch.description = source.description as never;
  if (source.dueAt && source.dueHasTime) {
    patch.dueAt = source.dueAt;
    patch.dueHasTime = true;
  }
  if (Object.keys(patch).length > 0) await db.update(tasks).set(patch).where(and(eq(tasks.id, created.id), eq(tasks.workspaceId, ws.id)));

  const labelRows = await db
    .select({ labelId: taskLabels.labelId })
    .from(taskLabels)
    .where(and(eq(taskLabels.workspaceId, ws.id), eq(taskLabels.taskId, source.id)));
  if (labelRows.length > 0) {
    await db
      .insert(taskLabels)
      .values(labelRows.map((l) => ({ workspaceId: ws.id, taskId: created.id, labelId: l.labelId })))
      .onConflictDoNothing();
  }
  return created;
}

/**
 * Copies a task in its own project, at the end of the list: "Copy of <title>", with its description, priority, due date,
 * section, labels and people, and (for a top-level task) a copy of each of its subtasks. The copy starts in the project's
 * default status. Returns the copy's number and public id, or null when the task is not a live task of this project.
 */
export async function duplicateTask(ws: WorkspaceContext, projectId: number, taskUuid: string) {
  const columns = {
    id: tasks.id,
    title: tasks.title,
    description: tasks.description,
    priority: tasks.priority,
    dueAt: tasks.dueAt,
    dueHasTime: tasks.dueHasTime,
    sectionId: tasks.sectionId,
    phaseId: tasks.phaseId,
    parentTaskId: tasks.parentTaskId,
  };
  const [source] = await db
    .select(columns)
    .from(tasks)
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
  if (!source) return null;

  const copy = await copyOne(ws, projectId, source, `Copy of ${source.title}`.slice(0, MAX_TITLE), source.parentTaskId ?? undefined);
  if (!source.parentTaskId) {
    const subtasks = await db
      .select(columns)
      .from(tasks)
      .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.parentTaskId, source.id), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.position), asc(tasks.id));
    for (const subtask of subtasks) await copyOne(ws, projectId, subtask, subtask.title, copy.id);
  }
  return copy;
}
