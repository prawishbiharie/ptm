import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { taskAssignees, users, workspaceMembers } from "@/server/db/schema";
import { MAX_ASSIGNEES } from "@/lib/task-fields";
import { recordTaskActivity } from "@/server/activity/log";
import { notifyAssignment } from "@/server/notifications/notifications";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A person on a task, by public id. */
export type Assignee = { uuid: string; name: string };

/** The assignees of each task, by task id, A to Z. Tasks with nobody are missing from the map. */
export async function assigneesByTask(ws: WorkspaceContext, taskIds: number[]) {
  const result = new Map<number, Assignee[]>();
  if (taskIds.length === 0) return result;
  const rows = await db
    .select({ taskId: taskAssignees.taskId, uuid: workspaceMembers.uuid, name: users.name })
    .from(taskAssignees)
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, taskAssignees.memberId), eq(workspaceMembers.workspaceId, taskAssignees.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(taskAssignees.workspaceId, ws.id), inArray(taskAssignees.taskId, taskIds)))
    .orderBy(asc(users.name), asc(workspaceMembers.id));
  for (const row of rows) {
    const list = result.get(row.taskId) ?? [];
    list.push({ uuid: row.uuid, name: row.name });
    result.set(row.taskId, list);
  }
  return result;
}

/**
 * Internal ids of the active members of this Workspace with these public ids, or null when any of them is not one
 * (left, removed, another Workspace, made up). Duplicates are dropped.
 */
export async function resolveAssignees(ws: WorkspaceContext, uuids: string[]): Promise<number[] | null> {
  const wanted = [...new Set(uuids)];
  if (wanted.length === 0) return [];
  const rows = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, ws.id), inArray(workspaceMembers.uuid, wanted), isNull(workspaceMembers.removedAt)));
  return rows.length === wanted.length ? rows.map((r) => r.id) : null;
}

/** Internal ids of the members of this Workspace (current or former) with these public ids; unknown ids are skipped. */
export async function memberIdsOf(ws: WorkspaceContext, uuids: string[]): Promise<number[]> {
  if (uuids.length === 0) return [];
  const rows = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, ws.id), inArray(workspaceMembers.uuid, [...new Set(uuids)])));
  return rows.map((r) => r.id);
}

/** People to put on a task and people to take off it (internal member ids). Sent as changes, so two people editing at once both keep their part. */
export type AssigneeChange = { add: number[]; remove: number[] };

/** A task would end up with more than MAX_ASSIGNEES people. */
export class TooManyAssigneesError extends Error {
  constructor() {
    super(`A task can have at most ${MAX_ASSIGNEES} assignees.`);
  }
}

/**
 * Adds and removes assignees of a task inside the caller's transaction. Each person added or taken off gets one
 * history entry ("assigned this to Ann", "unassigned Ann"), and each added person a notice (not when it is the person
 * making the change). Returns whether anyone was added, so the caller can send the notice emails after commit.
 */
export async function changeTaskAssignees(tx: Tx, ws: WorkspaceContext, task: { id: number; projectId: number }, change: AssigneeChange) {
  const current = await tx
    .select({ memberId: taskAssignees.memberId })
    .from(taskAssignees)
    .where(and(eq(taskAssignees.workspaceId, ws.id), eq(taskAssignees.taskId, task.id)));
  const have = new Set(current.map((r) => r.memberId));
  const removed = [...new Set(change.remove)].filter((id) => have.has(id));
  const added = [...new Set(change.add)].filter((id) => !have.has(id) && !change.remove.includes(id));
  if (added.length === 0 && removed.length === 0) return false;
  if (have.size - removed.length + added.length > MAX_ASSIGNEES) throw new TooManyAssigneesError();

  if (removed.length > 0) {
    await tx
      .delete(taskAssignees)
      .where(and(eq(taskAssignees.workspaceId, ws.id), eq(taskAssignees.taskId, task.id), inArray(taskAssignees.memberId, removed)));
  }
  if (added.length > 0) {
    await tx.insert(taskAssignees).values(added.map((memberId) => ({ workspaceId: ws.id, taskId: task.id, memberId })));
  }

  const names = await memberNames(tx, ws, [...added, ...removed]);
  for (const id of removed) await recordTaskActivity(tx, ws, task.id, "task.assignee_changed", { from: names.get(id) ?? null, to: null });
  for (const id of added) {
    await recordTaskActivity(tx, ws, task.id, "task.assignee_changed", { from: null, to: names.get(id) ?? null });
    await notifyAssignment(tx, ws, { projectId: task.projectId, taskId: task.id, assigneeMemberId: id });
  }
  return added.length > 0;
}

async function memberNames(tx: Tx, ws: WorkspaceContext, ids: number[]) {
  if (ids.length === 0) return new Map<number, string>();
  const rows = await tx
    .select({ id: workspaceMembers.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), inArray(workspaceMembers.id, ids)));
  return new Map(rows.map((r) => [r.id, r.name]));
}
