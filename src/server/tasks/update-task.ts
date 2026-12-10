import "server-only";
import { and, asc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "@/server/db";
import { statuses, tasks, users, workspaceMembers } from "@/server/db/schema";
import { notifyAssignment } from "@/server/notifications/notifications";
import { queueNotificationEmails } from "@/server/notifications/email";
import { recordDescriptionEdit, recordStatusChange, recordTaskActivity } from "@/server/activity/log";
import { assertCanComplete } from "./open-subtasks";
import { positionAt } from "./position";
import type { RichText } from "@/lib/rich-text";
import type { Priority } from "@/lib/task-fields";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** The fields the task panel can change. Missing means unchanged; `null` clears due date and assignee. */
export type TaskPatch = {
  title?: string;
  /** The rich-text description, or null to clear it. */
  description?: RichText | null;
  /**
   * The description version the edit started from. When the stored one has moved on (someone else saved meanwhile),
   * nothing is saved and DescriptionConflictError says what is there now. Leave it out to overwrite regardless.
   */
  descriptionBase?: number;
  priority?: Priority;
  /** Calendar day ("YYYY-MM-DD") or null. Stored as UTC midnight with no time part. */
  dueDate?: string | null;
  /** Internal ids: the caller has already resolved public ids inside this Workspace and project. */
  statusId?: number;
  assigneeMemberId?: number | null;
  /**
   * Gives a top-level task a new spot in the project's order: right above `beforeTaskUuid`, or else right below
   * `afterTaskUuid`. With neither it stays where it is. The List uses it to reorder inside any grouping.
   */
  place?: { beforeTaskUuid: string | null; afterTaskUuid: string | null };
};

/** Someone else saved the description after this edit started; `current` and `version` are what is stored now. */
export class DescriptionConflictError extends Error {
  constructor(
    readonly current: RichText | null,
    readonly version: number,
  ) {
    super("The description was changed by someone else");
  }
}

/**
 * Changes a task of a project. Moving it into a Done status sets `completed_at` (kept if it was
 * already done) and moving it out clears it. Returns false when the task is not in this project. Moving it into Done
 * with open subtasks throws OpenSubtasksError unless `confirmOpenSubtasks` is true.
 */
export async function updateTask(
  ws: WorkspaceContext,
  projectId: number,
  taskUuid: string,
  patch: TaskPatch,
  confirmOpenSubtasks = false,
) {
  const updated = await db.transaction(async (tx) => {
    const [task] = await tx
      .select({
        id: tasks.id,
        completedAt: tasks.completedAt,
        title: tasks.title,
        priority: tasks.priority,
        dueAt: tasks.dueAt,
        statusId: tasks.statusId,
        assigneeMemberId: tasks.assigneeMemberId,
        parentTaskId: tasks.parentTaskId,
        description: tasks.description,
        descriptionVersion: tasks.descriptionVersion,
      })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)))
      // Locked until the end of the transaction, so two saves of the description cannot both pass the version check.
      .for("update");
    if (!task) return false;

    const set: Partial<typeof tasks.$inferInsert> = {};
    if (patch.title !== undefined) set.title = patch.title;
    let descriptionVersion: number | null = null;
    if (patch.description !== undefined) {
      if (patch.descriptionBase !== undefined && patch.descriptionBase !== task.descriptionVersion) {
        throw new DescriptionConflictError((task.description as RichText | null) ?? null, task.descriptionVersion);
      }
      set.description = patch.description;
      descriptionVersion = task.descriptionVersion + 1;
      set.descriptionVersion = descriptionVersion;
    }
    if (patch.priority !== undefined) set.priority = patch.priority;
    if (patch.assigneeMemberId !== undefined) set.assigneeMemberId = patch.assigneeMemberId;
    if (patch.dueDate !== undefined) {
      set.dueAt = patch.dueDate ? new Date(`${patch.dueDate}T00:00:00Z`) : null;
      set.dueHasTime = false;
    }
    if (patch.statusId !== undefined) {
      const [status] = await tx
        .select({ category: statuses.category })
        .from(statuses)
        .where(and(eq(statuses.id, patch.statusId), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
      if (!status) return false;
      await assertCanComplete(tx, ws, { id: task.id, statusId: task.statusId }, status.category, confirmOpenSubtasks);
      set.statusId = patch.statusId;
      set.completedAt = status.category === "done" ? (task.completedAt ?? new Date()) : null;
    }

    if (patch.place && (patch.place.beforeTaskUuid || patch.place.afterTaskUuid)) {
      // Only top-level tasks have a place in the project's order; subtasks are ordered under their parent.
      if (task.parentTaskId !== null) return false;
      const siblings = await tx
        .select({ id: tasks.id, uuid: tasks.uuid, position: tasks.position })
        .from(tasks)
        .where(
          and(
            eq(tasks.workspaceId, ws.id),
            eq(tasks.projectId, projectId),
            ne(tasks.id, task.id),
            isNull(tasks.parentTaskId),
            isNull(tasks.deletedAt),
            isNull(tasks.archivedAt),
          ),
        )
        .orderBy(asc(tasks.position), asc(tasks.id));
      let index: number;
      if (patch.place.beforeTaskUuid) index = siblings.findIndex((t) => t.uuid === patch.place?.beforeTaskUuid);
      else index = siblings.findIndex((t) => t.uuid === patch.place?.afterTaskUuid) + 1 || -1;
      if (index < 0) return false;
      set.position = await positionAt(tx, siblings, index);
    }

    if (Object.keys(set).length > 0) await tx.update(tasks).set(set).where(eq(tasks.id, task.id));

    // History: one entry for each field that really changed.
    const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
    if (patch.title !== undefined && patch.title !== task.title) {
      await recordTaskActivity(tx, ws, task.id, "task.title_changed", { from: task.title, to: patch.title });
    }
    if (patch.statusId !== undefined) await recordStatusChange(tx, ws, task.id, task.statusId, patch.statusId);
    if (patch.assigneeMemberId !== undefined && patch.assigneeMemberId !== task.assigneeMemberId) {
      const names = await memberNames(tx, ws, [task.assigneeMemberId, patch.assigneeMemberId]);
      await recordTaskActivity(tx, ws, task.id, "task.assignee_changed", {
        from: task.assigneeMemberId ? (names.get(task.assigneeMemberId) ?? null) : null,
        to: patch.assigneeMemberId ? (names.get(patch.assigneeMemberId) ?? null) : null,
      });
      if (patch.assigneeMemberId) await notifyAssignment(tx, ws, { projectId, taskId: task.id, assigneeMemberId: patch.assigneeMemberId });
    }
    if (patch.dueDate !== undefined && patch.dueDate !== day(task.dueAt)) {
      await recordTaskActivity(tx, ws, task.id, "task.due_changed", { from: day(task.dueAt), to: patch.dueDate });
    }
    if (patch.priority !== undefined && patch.priority !== task.priority) {
      await recordTaskActivity(tx, ws, task.id, "task.priority_changed", { from: task.priority, to: patch.priority });
    }
    if (patch.description !== undefined) await recordDescriptionEdit(tx, ws, task.id);
    return { descriptionVersion };
  });
  // After the commit, so a new assignment notice exists when the emailer looks for it.
  if (updated && patch.assigneeMemberId) await queueNotificationEmails(ws.id);
  return updated;
}

/** Soft-deletes a task and its subtasks: they leave every view but stay in the database. */
export async function deleteTask(ws: WorkspaceContext, projectId: number, taskUuid: string) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    await recordTaskActivity(tx, ws, task.id, "task.deleted");
    await tx
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(and(eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt), or(eq(tasks.id, task.id), eq(tasks.parentTaskId, task.id))));
    return true;
  });
}

/** Display names of workspace members by internal id (ids that are null are skipped). */
async function memberNames(tx: Pick<typeof db, "select">, ws: WorkspaceContext, ids: (number | null)[]) {
  const wanted = ids.filter((id): id is number => id !== null);
  if (wanted.length === 0) return new Map<number, string>();
  const rows = await tx
    .select({ id: workspaceMembers.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), inArray(workspaceMembers.id, wanted)));
  return new Map(rows.map((r) => [r.id, r.name]));
}
