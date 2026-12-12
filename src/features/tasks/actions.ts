"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { phases, sections, statuses, tasks } from "@/server/db/schema";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { findProjectForUser, listProjectOptions } from "@/server/projects/queries";
import { setTaskLabels } from "@/server/labels/labels";
import { memberIdsOf, resolveAssignees, TooManyAssigneesError } from "@/server/tasks/assignees";
import { createTask } from "@/server/tasks/create-task";
import { duplicateTask } from "@/server/tasks/duplicate-task";
import { moveTaskToProject } from "@/server/tasks/move-to-project";
import { moveTask } from "@/server/tasks/move-task";
import { OpenSubtasksError } from "@/server/tasks/open-subtasks";
import { setTaskDone } from "@/server/tasks/set-task-done";
import { DescriptionConflictError, deleteTask, updateTask, type TaskPatch } from "@/server/tasks/update-task";
import { recurrenceSchema } from "@/lib/recurrence";
import { MAX_RICH_TEXT_LENGTH, type RichText } from "@/lib/rich-text";
import { MAX_ASSIGNEES, priorities } from "@/lib/task-fields";

const newTaskSchema = z.object({
  projectUuid: z.uuid(),
  title: z.string().trim().min(1).max(500),
  priority: z.enum(priorities).default("none"),
  dueDate: z.iso.date().nullable().default(null),
  recurrence: recurrenceSchema.nullable().default(null),
  assigneeUuids: z.array(z.uuid()).max(MAX_ASSIGNEES).default([]),
  statusUuid: z.uuid().nullable().default(null),
  labelUuids: z.array(z.uuid()).max(20).default([]),
  sectionUuid: z.uuid().nullable().default(null),
  phaseUuid: z.uuid().nullable().default(null),
});

export type CreateTaskResult = { ok: true; key: string; uuid: string } | { ok: false; error: string };

/** Creates a task in a project the signed-in member can use. */
export async function createTaskAction(input: z.input<typeof newTaskSchema>): Promise<CreateTaskResult> {
  const parsed = newTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a task title." };
  const { projectUuid, title, priority, dueDate, recurrence, assigneeUuids, statusUuid, labelUuids, sectionUuid, phaseUuid } = parsed.data;

  const user = await requireUser();
  const found = await findProjectForUser(user, projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("task"))) return { ok: false, error: TOO_FAST };

  const assigneeMemberIds = await resolveAssignees(found.workspace, assigneeUuids);
  if (!assigneeMemberIds) return { ok: false, error: "That person is not in this Workspace." };

  let statusId: number | undefined;
  if (statusUuid) {
    const [status] = await db
      .select({ id: statuses.id })
      .from(statuses)
      .where(and(eq(statuses.uuid, statusUuid), eq(statuses.projectId, found.project.id), eq(statuses.workspaceId, found.workspace.id)));
    if (!status) return { ok: false, error: "That status is not in this project." };
    statusId = status.id;
  }

  let sectionId: number | undefined;
  if (sectionUuid) {
    const [section] = await db
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.uuid, sectionUuid), eq(sections.projectId, found.project.id), eq(sections.workspaceId, found.workspace.id)));
    if (!section) return { ok: false, error: "That section is not in this project." };
    sectionId = section.id;
  }

  let phaseId: number | undefined;
  if (phaseUuid) {
    const [phase] = await db
      .select({ id: phases.id })
      .from(phases)
      .where(and(eq(phases.uuid, phaseUuid), eq(phases.projectId, found.project.id), eq(phases.workspaceId, found.workspace.id)));
    if (!phase) return { ok: false, error: "That phase is not in this project." };
    phaseId = phase.id;
  }

  const task = await createTask(found.workspace, { projectId: found.project.id, title, priority, dueDate, recurrence: dueDate ? recurrence : null, assigneeMemberIds, statusId, sectionId, phaseId });
  // A label that was removed a moment ago is simply not attached; the task is made either way.
  if (labelUuids.length > 0 && found.workspace.role !== "guest") await setTaskLabels(found.workspace, found.project.id, task.uuid, labelUuids);
  revalidatePath("/", "layout");
  return { ok: true, key: `${found.project.key}-${task.number}`, uuid: task.uuid };
}

/** Adds a subtask to a top-level task of a project the signed-in member can use. */
export async function createSubtaskAction(projectUuid: string, parentUuid: string, title: string): Promise<CreateTaskResult> {
  const parsed = z
    .object({ projectUuid: z.uuid(), parentUuid: z.uuid(), title: z.string().trim().min(1).max(500) })
    .safeParse({ projectUuid, parentUuid, title });
  if (!parsed.success) return { ok: false, error: "Enter a subtask title." };

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("task"))) return { ok: false, error: TOO_FAST };

  const [parent] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.uuid, parsed.data.parentUuid),
        eq(tasks.workspaceId, found.workspace.id),
        eq(tasks.projectId, found.project.id),
        isNull(tasks.parentTaskId),
        isNull(tasks.deletedAt),
      ),
    );
  if (!parent) return { ok: false, error: "That task can no longer have subtasks." };

  const task = await createTask(found.workspace, { projectId: found.project.id, title: parsed.data.title, parentTaskId: parent.id });
  revalidatePath("/", "layout");
  return { ok: true, key: `${found.project.key}-${task.number}`, uuid: task.uuid };
}

/** The answer for a task that cannot be marked Done yet because subtasks are open and nobody confirmed. Refreshes the pages so the next try sees the real count. */
function openSubtasksResult(error: OpenSubtasksError): UpdateTaskResult {
  revalidatePath("/", "layout");
  const { count } = error;
  return {
    ok: false,
    error: `This task has ${count} open ${count === 1 ? "subtask" : "subtasks"}. Try again to mark it as done anyway.`,
    openSubtasks: count,
  };
}

/** Completes or reopens a task. A task with open subtasks is only completed when `confirmOpenSubtasks` is true. */
export async function setTaskDoneAction(
  projectUuid: string,
  taskUuid: string,
  done: boolean,
  confirmOpenSubtasks = false,
): Promise<UpdateTaskResult> {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid() }).safeParse({ projectUuid, taskUuid });
  if (!ids.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  try {
    if (!(await setTaskDone(found.workspace, found.project.id, ids.data.taskUuid, done, confirmOpenSubtasks === true))) {
      return { ok: false, error: "That task no longer exists." };
    }
  } catch (error) {
    if (error instanceof OpenSubtasksError) return openSubtasksResult(error);
    throw error;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const richTextSchema = z
  .object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() })
  .refine((doc) => JSON.stringify(doc).length <= MAX_RICH_TEXT_LENGTH);

const patchSchema = z.object({
  title: z.string().trim().min(1).max(500).optional(),
  description: richTextSchema.nullable().optional(),
  descriptionBase: z.number().int().min(0).optional(),
  priority: z.enum(priorities).optional(),
  dueDate: z.iso.date().nullable().optional(),
  statusUuid: z.uuid().optional(),
  /** How the task repeats, or null to stop. Needs a due date (the one in this patch, else the stored one). */
  recurrence: recurrenceSchema.nullable().optional(),
  /** People to put on the task and take off it (member ids). */
  assignees: z.object({ add: z.array(z.uuid()).max(MAX_ASSIGNEES).default([]), remove: z.array(z.uuid()).max(200).default([]) }).optional(),
  place: z.object({ beforeTaskUuid: z.uuid().nullable(), afterTaskUuid: z.uuid().nullable() }).optional(),
});

export type UpdateTaskResult =
  | { ok: true; descriptionVersion?: number }
  | {
      ok: false;
      error: string;
      openSubtasks?: number;
      /** The description was saved by someone else meanwhile: what is stored now. */
      conflict?: { description: RichText | null; version: number };
    };

/** Changes the title, status, priority, due date or assignees of a task, and/or its place in the order (`place`). Only the fields sent change. */
export async function updateTaskAction(
  projectUuid: string,
  taskUuid: string,
  patch: z.input<typeof patchSchema>,
  confirmOpenSubtasks = false,
): Promise<UpdateTaskResult> {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid() }).safeParse({ projectUuid, taskUuid });
  const fields = patchSchema.safeParse(patch);
  if (!ids.success || !fields.success) {
    const tooLong = !fields.success && fields.error.issues.some((issue) => issue.path[0] === "description");
    return { ok: false, error: tooLong ? "The description is too long to save." : "That change is not valid." };
  }

  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  const { workspace, project } = found;

  const resolved: TaskPatch = {
    title: fields.data.title,
    description: fields.data.description,
    descriptionBase: fields.data.descriptionBase,
    priority: fields.data.priority,
    dueDate: fields.data.dueDate,
    recurrence: fields.data.recurrence,
    place: fields.data.place,
  };

  if (fields.data.statusUuid) {
    const [status] = await db
      .select({ id: statuses.id })
      .from(statuses)
      .where(and(eq(statuses.uuid, fields.data.statusUuid), eq(statuses.workspaceId, workspace.id), eq(statuses.projectId, project.id)));
    if (!status) return { ok: false, error: "That status is not in this project." };
    resolved.statusId = status.id;
  }

  if (fields.data.assignees) {
    const add = await resolveAssignees(workspace, fields.data.assignees.add);
    if (!add) return { ok: false, error: "That person is not in this Workspace." };
    // Taking someone off needs no check: a person who is not on the task is simply skipped.
    const remove = await memberIdsOf(workspace, fields.data.assignees.remove);
    resolved.assignees = { add, remove };
  }

  let saved: Awaited<ReturnType<typeof updateTask>>;
  try {
    saved = await updateTask(workspace, project.id, ids.data.taskUuid, resolved, confirmOpenSubtasks === true);
    if (!saved) return { ok: false, error: "That task no longer exists." };
  } catch (error) {
    if (error instanceof OpenSubtasksError) return openSubtasksResult(error);
    if (error instanceof TooManyAssigneesError) return { ok: false, error: error.message };
    if (error instanceof DescriptionConflictError) {
      return {
        ok: false,
        error: "Someone else changed this description while you were editing.",
        conflict: { description: error.current, version: error.version },
      };
    }
    throw error;
  }
  revalidatePath("/", "layout");
  return saved.descriptionVersion === null ? { ok: true } : { ok: true, descriptionVersion: saved.descriptionVersion };
}

/** Moves a task into a status column, above `beforeTaskUuid` (or at the end when that is null). */
export async function moveTaskAction(
  projectUuid: string,
  taskUuid: string,
  target: { statusUuid: string; beforeTaskUuid: string | null },
  confirmOpenSubtasks = false,
): Promise<UpdateTaskResult> {
  const parsed = z
    .object({ projectUuid: z.uuid(), taskUuid: z.uuid(), statusUuid: z.uuid(), beforeTaskUuid: z.uuid().nullable() })
    .safeParse({ projectUuid, taskUuid, ...target });
  if (!parsed.success) return { ok: false, error: "That move is not valid." };

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  const { workspace, project } = found;

  const [status] = await db
    .select({ id: statuses.id })
    .from(statuses)
    .where(and(eq(statuses.uuid, parsed.data.statusUuid), eq(statuses.workspaceId, workspace.id), eq(statuses.projectId, project.id)));
  if (!status) return { ok: false, error: "That status is not in this project." };

  let moved: boolean;
  try {
    moved = await moveTask(
      workspace,
      project.id,
      parsed.data.taskUuid,
      { statusId: status.id, beforeTaskUuid: parsed.data.beforeTaskUuid },
      confirmOpenSubtasks === true,
    );
  } catch (error) {
    if (error instanceof OpenSubtasksError) return openSubtasksResult(error);
    throw error;
  }
  if (!moved) return { ok: false, error: "That task no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Removes a task (and its subtasks) from the project. */
export async function deleteTaskAction(projectUuid: string, taskUuid: string): Promise<UpdateTaskResult> {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid() }).safeParse({ projectUuid, taskUuid });
  if (!ids.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  if (!(await deleteTask(found.workspace, found.project.id, ids.data.taskUuid))) return { ok: false, error: "That task no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Copies a task (and its subtasks) in its own project: "Copy of …", in the default status. */
export async function duplicateTaskAction(projectUuid: string, taskUuid: string): Promise<CreateTaskResult> {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid() }).safeParse({ projectUuid, taskUuid });
  if (!ids.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!(await withinContentLimit("task"))) return { ok: false, error: TOO_FAST };
  const copy = await duplicateTask(found.workspace, found.project.id, ids.data.taskUuid);
  if (!copy) return { ok: false, error: "That task no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true, key: `${found.project.key}-${copy.number}`, uuid: copy.uuid };
}

export type MoveTargets = { ok: true; projects: { uuid: string; name: string; key: string }[] } | { ok: false; error: string };

/** The projects a task of this project can be moved to: every other project the member can see. */
export async function listMoveTargetsAction(projectUuid: string): Promise<MoveTargets> {
  const id = z.uuid().safeParse(projectUuid);
  if (!id.success) return { ok: false, error: "That project is not available." };
  const user = await requireUser();
  const found = await findProjectForUser(user, id.data);
  if (!found) return { ok: false, error: "That project is not available." };
  const all = await listProjectOptions(found.workspace);
  return { ok: true, projects: all.filter((p) => p.uuid !== found.project.uuid) };
}

export type MoveToProjectActionResult = { ok: true; key: string; projectUuid: string; projectName: string } | { ok: false; error: string };

/** Moves a task (with its subtasks) to another project the member can use. */
export async function moveTaskToProjectAction(projectUuid: string, taskUuid: string, targetProjectUuid: string): Promise<MoveToProjectActionResult> {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid(), targetProjectUuid: z.uuid() }).safeParse({ projectUuid, taskUuid, targetProjectUuid });
  if (!ids.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  const target = await findProjectForUser(user, ids.data.targetProjectUuid);
  if (!found || !target) return { ok: false, error: "That project is not available." };
  if (found.workspace.role === "guest") return { ok: false, error: "You cannot move tasks." };
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  const result = await moveTaskToProject(found.workspace, found.project.id, target.project.id, ids.data.taskUuid);
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true, key: result.key, projectUuid: target.project.uuid, projectName: target.project.name };
}
