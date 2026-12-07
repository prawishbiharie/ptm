import "server-only";
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { labels, taskLabels, tasks } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import { cleanLabelName, labelColors, parseLabelColor, type LabelSummary } from "@/lib/labels";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** Every label of the Workspace, A to Z. */
export async function listLabels(ws: WorkspaceContext): Promise<LabelSummary[]> {
  const rows = await db
    .select({ uuid: labels.uuid, name: labels.name, color: labels.color })
    .from(labels)
    .where(eq(labels.workspaceId, ws.id))
    .orderBy(asc(sql`lower(${labels.name})`), asc(labels.id));
  return rows.map((r) => ({ uuid: r.uuid, name: r.name, color: parseLabelColor(r.color) }));
}

/** The labels of some tasks, by task id, each list A to Z. Tasks without labels are missing from the map. */
export async function labelsByTask(ws: WorkspaceContext, taskIds: number[]) {
  const result = new Map<number, LabelSummary[]>();
  if (taskIds.length === 0) return result;
  const rows = await db
    .select({ taskId: taskLabels.taskId, uuid: labels.uuid, name: labels.name, color: labels.color })
    .from(taskLabels)
    .innerJoin(labels, and(eq(labels.id, taskLabels.labelId), eq(labels.workspaceId, taskLabels.workspaceId)))
    .where(and(eq(taskLabels.workspaceId, ws.id), inArray(taskLabels.taskId, taskIds)))
    .orderBy(asc(sql`lower(${labels.name})`), asc(labels.id));
  for (const row of rows) {
    const list = result.get(row.taskId) ?? [];
    list.push({ uuid: row.uuid, name: row.name, color: parseLabelColor(row.color) });
    result.set(row.taskId, list);
  }
  return result;
}

/**
 * Makes a label, or returns the one that already has this name (names are unique per Workspace, ignoring case).
 * New labels take the colors in turn, so neighbors look different.
 */
export async function createLabel(ws: WorkspaceContext, rawName: string): Promise<LabelSummary> {
  const name = cleanLabelName(rawName);
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ uuid: labels.uuid, name: labels.name, color: labels.color })
      .from(labels)
      .where(and(eq(labels.workspaceId, ws.id), sql`lower(${labels.name}) = lower(${name})`));
    if (existing) return { uuid: existing.uuid, name: existing.name, color: parseLabelColor(existing.color) };

    const [{ n }] = await tx.select({ n: count() }).from(labels).where(eq(labels.workspaceId, ws.id));
    const color = labelColors[n % labelColors.length];
    const [created] = await tx
      .insert(labels)
      .values({ workspaceId: ws.id, name, color })
      // Two people adding the same name at once: the second one gets the first one's label back.
      .onConflictDoNothing()
      .returning({ uuid: labels.uuid, name: labels.name, color: labels.color });
    if (created) return { uuid: created.uuid, name: created.name, color: parseLabelColor(created.color) };

    const [again] = await tx
      .select({ uuid: labels.uuid, name: labels.name, color: labels.color })
      .from(labels)
      .where(and(eq(labels.workspaceId, ws.id), sql`lower(${labels.name}) = lower(${name})`));
    return { uuid: again.uuid, name: again.name, color: parseLabelColor(again.color) };
  });
}

/**
 * Gives a task exactly these labels (public ids): the missing ones are added, the others removed, and each
 * change is written to the task's history. Returns false when the task is not in this project or a label is not
 * in this Workspace.
 */
export async function setTaskLabels(ws: WorkspaceContext, projectId: number, taskUuid: string, labelUuids: string[]) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
    if (!task) return false;

    const wanted = [...new Set(labelUuids)];
    const found =
      wanted.length === 0
        ? []
        : await tx
            .select({ id: labels.id, uuid: labels.uuid, name: labels.name })
            .from(labels)
            .where(and(eq(labels.workspaceId, ws.id), inArray(labels.uuid, wanted)));
    if (found.length !== wanted.length) return false;

    const current = await tx
      .select({ id: labels.id, name: labels.name })
      .from(taskLabels)
      .innerJoin(labels, and(eq(labels.id, taskLabels.labelId), eq(labels.workspaceId, taskLabels.workspaceId)))
      .where(and(eq(taskLabels.workspaceId, ws.id), eq(taskLabels.taskId, task.id)));

    const wantedIds = new Set(found.map((l) => l.id));
    const currentIds = new Set(current.map((l) => l.id));
    const added = found.filter((l) => !currentIds.has(l.id));
    const removed = current.filter((l) => !wantedIds.has(l.id));

    if (added.length > 0) {
      await tx.insert(taskLabels).values(added.map((l) => ({ workspaceId: ws.id, taskId: task.id, labelId: l.id })));
    }
    if (removed.length > 0) {
      await tx
        .delete(taskLabels)
        .where(and(eq(taskLabels.workspaceId, ws.id), eq(taskLabels.taskId, task.id), inArray(taskLabels.labelId, removed.map((l) => l.id))));
    }
    for (const label of added) await recordTaskActivity(tx, ws, task.id, "task.label_added", { to: label.name });
    for (const label of removed) await recordTaskActivity(tx, ws, task.id, "task.label_removed", { from: label.name });
    return true;
  });
}
