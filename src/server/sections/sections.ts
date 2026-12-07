import "server-only";
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { projects, sections, tasks } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import { positionAt } from "@/server/tasks/position";
import { cleanSectionName, type SectionSummary } from "@/lib/sections";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** The sections of a project, in the order the member arranged them. */
export async function listSections(ws: WorkspaceContext, projectId: number): Promise<SectionSummary[]> {
  return db
    .select({ uuid: sections.uuid, name: sections.name })
    .from(sections)
    .where(and(eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)))
    .orderBy(asc(sections.position), asc(sections.id));
}

/** Every section of the Workspace with its project's public id, for quick-add's `/section`. The caller keeps only the projects the member can see. */
export async function listWorkspaceSections(ws: WorkspaceContext) {
  return db
    .select({ uuid: sections.uuid, name: sections.name, projectUuid: projects.uuid })
    .from(sections)
    .innerJoin(projects, and(eq(projects.id, sections.projectId), eq(projects.workspaceId, sections.workspaceId)))
    .where(eq(sections.workspaceId, ws.id))
    .orderBy(asc(projects.id), asc(sections.position), asc(sections.id));
}

const sameName = (projectId: number, name: string) => sql`${sections.projectId} = ${projectId} and lower(${sections.name}) = lower(${name})`;

/** Adds a section at the end. Returns null when the project already has a section with that name (ignoring case). */
export async function createSection(ws: WorkspaceContext, projectId: number, rawName: string): Promise<SectionSummary | null> {
  const name = cleanSectionName(rawName);
  return db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: sections.id }).from(sections).where(and(eq(sections.workspaceId, ws.id), sameName(projectId, name)));
    if (taken) return null;
    const [last] = await tx
      .select({ position: sections.position })
      .from(sections)
      .where(and(eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)))
      .orderBy(desc(sections.position))
      .limit(1);
    const [created] = await tx
      .insert(sections)
      .values({ workspaceId: ws.id, projectId, name, position: (last?.position ?? 0) + 1000 })
      .returning({ uuid: sections.uuid, name: sections.name });
    return created;
  });
}

/** Renames a section: "ok", "missing" (not in this project) or "taken" (another section has the name). */
export async function renameSection(ws: WorkspaceContext, projectId: number, sectionUuid: string, rawName: string) {
  const name = cleanSectionName(rawName);
  return db.transaction(async (tx) => {
    const [section] = await tx
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.uuid, sectionUuid), eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)));
    if (!section) return "missing" as const;
    const [taken] = await tx
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.workspaceId, ws.id), sameName(projectId, name), sql`${sections.id} <> ${section.id}`));
    if (taken) return "taken" as const;
    await tx.update(sections).set({ name }).where(eq(sections.id, section.id));
    return "ok" as const;
  });
}

/** Deletes a section. Its tasks stay in the project, without a section. Returns false when it is not in this project. */
export async function deleteSection(ws: WorkspaceContext, projectId: number, sectionUuid: string) {
  return db.transaction(async (tx) => {
    const [section] = await tx
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.uuid, sectionUuid), eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)));
    if (!section) return false;
    await tx.update(tasks).set({ sectionId: null }).where(and(eq(tasks.workspaceId, ws.id), eq(tasks.sectionId, section.id)));
    await tx.delete(sections).where(eq(sections.id, section.id));
    return true;
  });
}

/** Moves a section one place up or down by trading places with its neighbor. Returns false when it is not in this project. */
export async function moveSection(ws: WorkspaceContext, projectId: number, sectionUuid: string, direction: "up" | "down") {
  return db.transaction(async (tx) => {
    const all = await tx
      .select({ id: sections.id, uuid: sections.uuid, position: sections.position })
      .from(sections)
      .where(and(eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)))
      .orderBy(asc(sections.position), asc(sections.id));
    const index = all.findIndex((s) => s.uuid === sectionUuid);
    if (index < 0) return false;
    const other = all[direction === "up" ? index - 1 : index + 1];
    if (!other) return true; // Already at the edge: nothing to do.
    const here = all[index];
    // Equal positions would make the swap a no-op, so renumber the whole list first when that happens.
    if (here.position === other.position) {
      for (const [i, s] of all.entries()) await tx.update(sections).set({ position: (i + 1) * 1000 }).where(eq(sections.id, s.id));
      here.position = (index + 1) * 1000;
      other.position = (all.indexOf(other) + 1) * 1000;
    }
    await tx.update(sections).set({ position: other.position }).where(eq(sections.id, here.id));
    await tx.update(sections).set({ position: here.position }).where(eq(sections.id, other.id));
    return true;
  });
}

/**
 * Puts a top-level task in a section (or in none, with null) and writes it to the task's history.
 * With `place`, the task also takes a spot in the section's order: right above `beforeTaskUuid`, or at the end
 * when that is null; without it (or into an empty section) the task keeps its position. Only a change of section is written to history.
 * Returns false when the task is not a top-level task of this project, or the section or the anchor task is not in it.
 */
export async function setTaskSection(
  ws: WorkspaceContext,
  projectId: number,
  taskUuid: string,
  sectionUuid: string | null,
  place?: { beforeTaskUuid: string | null },
) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, sectionId: tasks.sectionId })
      .from(tasks)
      .where(
        and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)),
      );
    if (!task) return false;

    let target: { id: number; name: string } | null = null;
    if (sectionUuid) {
      const [found] = await tx
        .select({ id: sections.id, name: sections.name })
        .from(sections)
        .where(and(eq(sections.uuid, sectionUuid), eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)));
      if (!found) return false;
      target = found;
    }
    const sectionChanged = (target?.id ?? null) !== task.sectionId;

    let position: number | undefined;
    if (place) {
      // The section as it is without the moved task, in display order.
      const siblings = await tx
        .select({ id: tasks.id, uuid: tasks.uuid, position: tasks.position })
        .from(tasks)
        .where(
          and(
            eq(tasks.workspaceId, ws.id),
            eq(tasks.projectId, projectId),
            target ? eq(tasks.sectionId, target.id) : isNull(tasks.sectionId),
            ne(tasks.id, task.id),
            isNull(tasks.parentTaskId),
            isNull(tasks.deletedAt),
            isNull(tasks.archivedAt),
          ),
        )
        .orderBy(asc(tasks.position), asc(tasks.id));
      let index = siblings.length;
      if (place.beforeTaskUuid) {
        index = siblings.findIndex((t) => t.uuid === place.beforeTaskUuid);
        if (index < 0) return false;
      }
      // An empty section has no neighbors to place against, so the task keeps its position (and its place on the Board).
      if (siblings.length > 0) position = await positionAt(tx, siblings, index);
    }
    if (!sectionChanged && position === undefined) return true;

    let from: string | null = null;
    if (task.sectionId !== null) {
      const [current] = await tx.select({ name: sections.name }).from(sections).where(eq(sections.id, task.sectionId));
      from = current?.name ?? null;
    }
    await tx
      .update(tasks)
      .set({ sectionId: target?.id ?? null, ...(position === undefined ? {} : { position }) })
      .where(eq(tasks.id, task.id));
    if (sectionChanged) await recordTaskActivity(tx, ws, task.id, "task.section_changed", { from, to: target?.name ?? null });
    return true;
  });
}
