import { recurrenceSchema, type Recurrence } from "@/lib/recurrence";
import "server-only";
import { and, asc, count, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { phases, sections, statuses, tasks } from "@/server/db/schema";
import type { LabelSummary } from "@/lib/labels";
import type { RichText } from "@/lib/rich-text";
import type { Priority, StatusCategory } from "@/lib/task-fields";
import { labelsByTask } from "@/server/labels/labels";
import { assigneesByTask, type Assignee } from "./assignees";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** A project's status, as the UI sees it (public id only). */
export type StatusSummary = {
  uuid: string;
  name: string;
  category: StatusCategory;
  isDefault: boolean;
};

/** One task of a project (top-level or subtask). Public ids only. */
export type TaskRow = {
  uuid: string;
  /** Human key such as `GEN-4`. Display only. */
  key: string;
  title: string;
  priority: Priority;
  /** Calendar day ("YYYY-MM-DD"), or null. Date-only due dates are stored as UTC midnight. */
  dueDate: string | null;
  statusUuid: string;
  /** The people it is assigned to, A to Z; empty when nobody. */
  assignees: Assignee[];
  /** The labels on the task, A to Z. */
  labels: LabelSummary[];
  /** The section the task is in, or null. Only top-level tasks have one. */
  sectionUuid: string | null;
  /** The phase the task is in, or null. Only top-level tasks have one. */
  phaseUuid: string | null;
  /** The parent task's id when this is a subtask, else null. */
  parentUuid: string | null;
  subtaskTotal: number;
  subtaskDone: number;
  /** Subtasks that are still open (neither Done nor Canceled). */
  subtaskOpen: number;
  /** How the task repeats, or null. */
  recurrence: Recurrence | null;
};

/** The project's statuses in workflow order. */
export async function listProjectStatuses(ws: WorkspaceContext, projectId: number): Promise<StatusSummary[]> {
  return db
    .select({ uuid: statuses.uuid, name: statuses.name, category: statuses.category, isDefault: statuses.isDefault })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
    .orderBy(asc(statuses.position), asc(statuses.id));
}

const parentTask = alias(tasks, "parent_task");

/** Tasks of a project that match `scope`, with assignee, status and subtask counts, in manual order. */
async function selectTaskRows(ws: WorkspaceContext, project: { id: number; key: string }, scope: ReturnType<typeof and>): Promise<TaskRow[]> {
  const rows = await db
    .select({
      id: tasks.id,
      uuid: tasks.uuid,
      number: tasks.number,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      recurrence: tasks.recurrence,
      statusUuid: statuses.uuid,
      parentUuid: parentTask.uuid,
      sectionUuid: sections.uuid,
      phaseUuid: phases.uuid,
    })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .leftJoin(parentTask, eq(parentTask.id, tasks.parentTaskId))
    .leftJoin(sections, and(eq(sections.id, tasks.sectionId), eq(sections.projectId, tasks.projectId)))
    .leftJoin(phases, and(eq(phases.id, tasks.phaseId), eq(phases.projectId, tasks.projectId)))
    .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.projectId, project.id), isNull(tasks.deletedAt), isNull(tasks.archivedAt), scope))
    .orderBy(asc(tasks.position), asc(tasks.id));

  const [subtaskCounts, taskLabelMap, assigneeMap] = await Promise.all([
    countSubtasks(
      ws,
      rows.map((r) => r.id),
    ),
    labelsByTask(
      ws,
      rows.map((r) => r.id),
    ),
    assigneesByTask(
      ws,
      rows.map((r) => r.id),
    ),
  ]);

  return rows.map((r) => ({
    uuid: r.uuid,
    key: `${project.key}-${r.number}`,
    title: r.title,
    priority: r.priority,
    dueDate: r.dueAt ? r.dueAt.toISOString().slice(0, 10) : null,
    recurrence: parseRecurrence(r.recurrence),
    statusUuid: r.statusUuid,
    assignees: assigneeMap.get(r.id) ?? [],
    labels: taskLabelMap.get(r.id) ?? [],
    sectionUuid: r.sectionUuid,
    phaseUuid: r.phaseUuid,
    parentUuid: r.parentUuid,
    subtaskTotal: subtaskCounts.get(r.id)?.total ?? 0,
    subtaskDone: subtaskCounts.get(r.id)?.done ?? 0,
    subtaskOpen: subtaskCounts.get(r.id)?.open ?? 0,
  }));
}

/** The project's top-level tasks (subtasks only show as progress counts), in manual order. */
export async function listProjectTasks(ws: WorkspaceContext, project: { id: number; key: string }): Promise<TaskRow[]> {
  return selectTaskRows(ws, project, isNull(tasks.parentTaskId));
}

/** Every subtask of the project, in manual order. Group them by `parentUuid`. */
export async function listProjectSubtasks(ws: WorkspaceContext, project: { id: number; key: string }): Promise<TaskRow[]> {
  return selectTaskRows(ws, project, isNotNull(tasks.parentTaskId));
}

/** A task's description and the version it is at (saves must name the version they started from). */
export type TaskDescription = { doc: RichText | null; version: number };

/** The description of one task of a project. Loaded only for the open task panel. */
export async function getTaskDescription(ws: WorkspaceContext, projectId: number, taskUuid: string): Promise<TaskDescription> {
  const [row] = await db
    .select({ description: tasks.description, version: tasks.descriptionVersion })
    .from(tasks)
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
  return { doc: (row?.description as RichText | null | undefined) ?? null, version: row?.version ?? 0 };
}

/** Subtask totals, done and open counts per parent task id. */
export async function countSubtasks(ws: WorkspaceContext, parentIds: number[]) {
  const result = new Map<number, { total: number; done: number; open: number }>();
  if (parentIds.length === 0) return result;

  const rows = await db
    .select({ parentId: tasks.parentTaskId, category: statuses.category, n: count() })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .where(and(eq(tasks.workspaceId, ws.id), inArray(tasks.parentTaskId, parentIds), isNull(tasks.deletedAt), isNull(tasks.archivedAt)))
    .groupBy(tasks.parentTaskId, statuses.category);

  for (const row of rows) {
    if (row.parentId === null) continue;
    const entry = result.get(row.parentId) ?? { total: 0, done: 0, open: 0 };
    entry.total += row.n;
    if (row.category === "done") entry.done += row.n;
    if (row.category === "not_started" || row.category === "active") entry.open += row.n;
    result.set(row.parentId, entry);
  }
  return result;
}

/** The stored rule, or null when there is none or it cannot be read (a task never fails to load because of it). */
export function parseRecurrence(value: unknown): Recurrence | null {
  if (!value) return null;
  const parsed = recurrenceSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
