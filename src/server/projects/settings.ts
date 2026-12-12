import "server-only";
import { and, asc, count, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { projectKeyAliases, projects, projectUserState, statuses, tasks } from "@/server/db/schema";
import { MAX_PROJECT_DESCRIPTION_LENGTH, MAX_PROJECT_NAME_LENGTH, MAX_STATUS_NAME_LENGTH, tidyDescription, type SettingsResult } from "@/lib/project-settings";
import { isValidProjectKey } from "@/lib/project-key";
import { canDeleteProject, canEditProject } from "@/lib/roles";
import { statusCategories, type StatusCategory } from "@/lib/task-fields";
import { recordProjectActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const NOT_ALLOWED = { ok: false, error: "You do not have access to change this project." } as const;
const GONE = { ok: false, error: "That project is not available." } as const;

/** Spaces trimmed and runs of whitespace collapsed to one. */
const tidy = (raw: string) => raw.trim().replace(/\s+/g, " ");

/** Whether a database error is a unique-constraint clash (two people saving the same name or key at once). */
const isUniqueViolation = (error: unknown) => (error as { cause?: { code?: string } }).cause?.code === "23505";

/** Locks the project row for this transaction and returns it, or null when it is not in this Workspace or was deleted. */
async function lockProject(tx: Transaction, ws: WorkspaceContext, projectId: number) {
  const [project] = await tx
    .select({ id: projects.id, name: projects.name, key: projects.key, description: projects.description, archivedAt: projects.archivedAt })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, ws.id), isNull(projects.deletedAt)))
    .for("update");
  return project ?? null;
}

export type SettingsStatus = {
  uuid: string;
  name: string;
  category: StatusCategory;
  isDefault: boolean;
  /** Top-level tasks in this status: the number the List and Board show. */
  taskCount: number;
  /** Subtasks in this status (they move with the status when it is deleted, but the List and Board do not count them). */
  subtaskCount: number;
};

export type ProjectSettings = {
  statuses: SettingsStatus[];
  /** Keys this project used to have; they stay reserved in the Workspace. */
  oldKeys: string[];
  archivedAt: string | null;
};

/** What the settings page shows besides the name and key: the statuses with their task counts, and the old keys. */
export async function getProjectSettings(ws: WorkspaceContext, projectId: number): Promise<ProjectSettings> {
  const [rows, aliases, [project]] = await Promise.all([
    db
      .select({
        uuid: statuses.uuid,
        name: statuses.name,
        category: statuses.category,
        isDefault: statuses.isDefault,
        taskCount: sql<number>`count(${tasks.id}) filter (where ${tasks.parentTaskId} is null)`.mapWith(Number),
        subtaskCount: sql<number>`count(${tasks.id}) filter (where ${tasks.parentTaskId} is not null)`.mapWith(Number),
      })
      .from(statuses)
      .leftJoin(tasks, and(eq(tasks.statusId, statuses.id), eq(tasks.workspaceId, statuses.workspaceId), isNull(tasks.deletedAt)))
      .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
      .groupBy(statuses.id)
      .orderBy(asc(statuses.position), asc(statuses.id)),
    db
      .select({ key: projectKeyAliases.key })
      .from(projectKeyAliases)
      .where(and(eq(projectKeyAliases.workspaceId, ws.id), eq(projectKeyAliases.projectId, projectId)))
      .orderBy(asc(projectKeyAliases.createdAt)),
    db.select({ archivedAt: projects.archivedAt }).from(projects).where(and(eq(projects.id, projectId), eq(projects.workspaceId, ws.id))),
  ]);
  return { statuses: rows, oldKeys: aliases.map((a) => a.key), archivedAt: project?.archivedAt?.toISOString() ?? null };
}

/**
 * Renames a project and/or changes its key. The old key is kept as an alias so it stays reserved
 * (and search keeps finding `OLD-12`); a key the project itself used before can be taken back.
 * Saving what is already there changes and logs nothing.
 */
export async function updateProjectDetails(
  ws: WorkspaceContext,
  projectId: number,
  input: { name: string; key: string; description: string },
): Promise<SettingsResult<{ name: string; key: string; description: string }>> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  const name = tidy(input.name);
  if (!name) return { ok: false, error: "Enter a project name." };
  if (name.length > MAX_PROJECT_NAME_LENGTH) return { ok: false, error: `Use ${MAX_PROJECT_NAME_LENGTH} characters or fewer.` };
  const description = tidyDescription(input.description);
  if (description && description.length > MAX_PROJECT_DESCRIPTION_LENGTH) return { ok: false, error: `Use ${MAX_PROJECT_DESCRIPTION_LENGTH} characters or fewer.` };
  if (!isValidProjectKey(input.key)) return { ok: false, error: "Use 2 to 10 capital letters or digits, starting with a letter." };
  const taken = { ok: false, error: `The key ${input.key} is already used in this Workspace.` } as const;

  try {
    return await db.transaction(async (tx) => {
      const project = await lockProject(tx, ws, projectId);
      if (!project) return GONE;

      if (input.key !== project.key) {
        const [other] = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.workspaceId, ws.id), eq(projects.key, input.key), ne(projects.id, project.id)));
        if (other) return taken;
        const [alias] = await tx
          .select({ id: projectKeyAliases.id, projectId: projectKeyAliases.projectId })
          .from(projectKeyAliases)
          .where(and(eq(projectKeyAliases.workspaceId, ws.id), eq(projectKeyAliases.key, input.key)));
        if (alias && alias.projectId !== project.id) return taken;
        // Taking back one of its own old keys: it stops being an alias and the key it leaves becomes one.
        if (alias) await tx.delete(projectKeyAliases).where(eq(projectKeyAliases.id, alias.id));
        await tx.insert(projectKeyAliases).values({ workspaceId: ws.id, projectId: project.id, key: project.key });
        await tx.update(projects).set({ key: input.key, updatedAt: new Date() }).where(eq(projects.id, project.id));
        await recordProjectActivity(tx, ws, project.id, "project.key_changed", { project: name, from: project.key, to: input.key });
      }
      if (name !== project.name) {
        await tx.update(projects).set({ name, updatedAt: new Date() }).where(eq(projects.id, project.id));
        await recordProjectActivity(tx, ws, project.id, "project.renamed", { from: project.name, to: name });
      }
      if (description !== (project.description ?? null)) {
        await tx.update(projects).set({ description, updatedAt: new Date() }).where(eq(projects.id, project.id));
        await recordProjectActivity(tx, ws, project.id, "project.description_changed", { project: name });
      }
      return { ok: true, name, key: input.key, description: description ?? "" } as const;
    });
  } catch (error) {
    // Two people picking the same key at once: the unique constraint decides.
    if (isUniqueViolation(error)) return taken;
    throw error;
  }
}

/** Archives a project (it leaves every list and search, its data stays) or brings it back. */
export async function setProjectArchived(ws: WorkspaceContext, projectId: number, archived: boolean): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, ws, projectId);
    if (!project) return GONE;
    if ((project.archivedAt !== null) === archived) return { ok: true } as const;
    await tx
      .update(projects)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(projects.id, project.id));
    await recordProjectActivity(tx, ws, project.id, archived ? "project.archived" : "project.restored", { project: project.name });
    return { ok: true } as const;
  });
}

/**
 * Deletes a project (Owner and Admin only). Its rows are kept with `deleted_at` set, so nothing is lost
 * to a slip, and its key stays reserved. The caller must type the project's key to confirm.
 */
export async function deleteProject(ws: WorkspaceContext, projectId: number, confirmKey: string): Promise<SettingsResult> {
  if (!canDeleteProject(ws.role)) return { ok: false, error: "Only an Owner or Admin can delete a project." };
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, ws, projectId);
    if (!project) return GONE;
    if (confirmKey.trim().toUpperCase() !== project.key) return { ok: false, error: `Type ${project.key} to confirm.` } as const;
    await tx.update(projects).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(projects.id, project.id));
    await recordProjectActivity(tx, ws, project.id, "project.deleted", { project: project.name });
    return { ok: true } as const;
  });
}

/** Whether another status of the project already has this name, ignoring capitals. */
async function nameTaken(tx: Transaction, ws: WorkspaceContext, projectId: number, name: string, exceptId?: number) {
  const [row] = await tx
    .select({ id: statuses.id })
    .from(statuses)
    .where(
      and(
        eq(statuses.workspaceId, ws.id),
        eq(statuses.projectId, projectId),
        sql`lower(${statuses.name}) = lower(${name})`,
        exceptId === undefined ? undefined : ne(statuses.id, exceptId),
      ),
    );
  return !!row;
}

function checkStatusName(raw: string): { name: string } | { error: string } {
  const name = tidy(raw);
  if (!name) return { error: "Enter a status name." };
  if (name.length > MAX_STATUS_NAME_LENGTH) return { error: `Use ${MAX_STATUS_NAME_LENGTH} characters or fewer.` };
  return { name };
}

const NAME_TAKEN = { ok: false, error: "This project already has a status with that name." } as const;

/** Adds a status at the end of the project's workflow. Its category is fixed from now on. */
export async function addStatus(ws: WorkspaceContext, projectId: number, input: { name: string; category: StatusCategory }): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  const checked = checkStatusName(input.name);
  if ("error" in checked) return { ok: false, error: checked.error };
  if (!statusCategories.includes(input.category)) return { ok: false, error: "Pick a category." };
  try {
    return await db.transaction(async (tx) => {
      const project = await lockProject(tx, ws, projectId);
      if (!project) return GONE;
      if (await nameTaken(tx, ws, projectId, checked.name)) return NAME_TAKEN;
      // It goes right after the last status of its own category (a new Active status after In progress, not after Canceled).
      const existing = await tx
        .select({ category: statuses.category, position: statuses.position })
        .from(statuses)
        .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
        .orderBy(asc(statuses.position), asc(statuses.id));
      const lastSame = existing.findLastIndex((s) => s.category === input.category);
      const anchor = lastSame >= 0 ? existing[lastSame] : existing.at(-1);
      const next = lastSame >= 0 ? existing[lastSame + 1] : undefined;
      const position = !anchor ? 1000 : next ? (anchor.position + next.position) / 2 : anchor.position + 1000;
      await tx.insert(statuses).values({ workspaceId: ws.id, projectId, name: checked.name, category: input.category, position });
      await recordProjectActivity(tx, ws, project.id, "project.status_added", { project: project.name, status: checked.name });
      return { ok: true } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return NAME_TAKEN;
    throw error;
  }
}

/** Renames a status. Tasks keep it; earlier history lines keep the name they were written with. */
export async function renameStatus(ws: WorkspaceContext, projectId: number, statusUuid: string, rawName: string): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  const checked = checkStatusName(rawName);
  if ("error" in checked) return { ok: false, error: checked.error };
  try {
    return await db.transaction(async (tx) => {
      const project = await lockProject(tx, ws, projectId);
      if (!project) return GONE;
      const [status] = await tx
        .select({ id: statuses.id, name: statuses.name })
        .from(statuses)
        .where(and(eq(statuses.uuid, statusUuid), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
      if (!status) return { ok: false, error: "That status is not in this project." } as const;
      if (status.name === checked.name) return { ok: true } as const;
      if (await nameTaken(tx, ws, projectId, checked.name, status.id)) return NAME_TAKEN;
      await tx.update(statuses).set({ name: checked.name, updatedAt: new Date() }).where(eq(statuses.id, status.id));
      await recordProjectActivity(tx, ws, project.id, "project.status_renamed", { project: project.name, from: status.name, to: checked.name });
      return { ok: true } as const;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return NAME_TAKEN;
    throw error;
  }
}

/** Moves a status one place up or down the workflow by trading places with its neighbor. */
export async function moveStatus(ws: WorkspaceContext, projectId: number, statusUuid: string, direction: "up" | "down"): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, ws, projectId);
    if (!project) return GONE;
    const all = await tx
      .select({ id: statuses.id, uuid: statuses.uuid, position: statuses.position })
      .from(statuses)
      .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
      .orderBy(asc(statuses.position), asc(statuses.id));
    const index = all.findIndex((s) => s.uuid === statusUuid);
    if (index < 0) return { ok: false, error: "That status is not in this project." } as const;
    const other = all[direction === "up" ? index - 1 : index + 1];
    if (!other) return { ok: true } as const; // Already at the edge.
    // Renumber first so the swap always changes something, even if two positions were equal.
    for (const [i, s] of all.entries()) await tx.update(statuses).set({ position: (i + 1) * 1000 }).where(eq(statuses.id, s.id));
    const here = (index + 1) * 1000;
    const there = (all.indexOf(other) + 1) * 1000;
    await tx.update(statuses).set({ position: there }).where(eq(statuses.id, all[index].id));
    await tx.update(statuses).set({ position: here }).where(eq(statuses.id, other.id));
    return { ok: true } as const;
  });
}

/** Makes a Not started status the one new tasks begin in and reopened tasks return to. */
export async function setDefaultStatus(ws: WorkspaceContext, projectId: number, statusUuid: string): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, ws, projectId);
    if (!project) return GONE;
    const [status] = await tx
      .select({ id: statuses.id, name: statuses.name, category: statuses.category, isDefault: statuses.isDefault })
      .from(statuses)
      .where(and(eq(statuses.uuid, statusUuid), eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
    if (!status) return { ok: false, error: "That status is not in this project." } as const;
    if (status.category !== "not_started") return { ok: false, error: "Only a Not started status can be the default." } as const;
    if (status.isDefault) return { ok: true } as const;
    // The database allows one default per project, so the old one is cleared first.
    await tx.update(statuses).set({ isDefault: false }).where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
    await tx.update(statuses).set({ isDefault: true, updatedAt: new Date() }).where(eq(statuses.id, status.id));
    await recordProjectActivity(tx, ws, project.id, "project.status_default", { project: project.name, status: status.name });
    return { ok: true } as const;
  });
}

/**
 * Deletes a status. The default status stays (pick another default first), and every category keeps at least one
 * status. Tasks in it (including subtasks and finished ones) move to `moveToUuid`, which must be another status of
 * the same category, so nothing changes about whether they count as done. Saved filters on the status are dropped.
 */
export async function deleteStatus(
  ws: WorkspaceContext,
  projectId: number,
  statusUuid: string,
  moveToUuid: string | null,
): Promise<SettingsResult> {
  if (!canEditProject(ws.role)) return NOT_ALLOWED;
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, ws, projectId);
    if (!project) return GONE;
    const all = await tx
      .select({ id: statuses.id, uuid: statuses.uuid, name: statuses.name, category: statuses.category, isDefault: statuses.isDefault })
      .from(statuses)
      .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)));
    const status = all.find((s) => s.uuid === statusUuid);
    if (!status) return { ok: false, error: "That status is not in this project." } as const;
    if (status.isDefault) return { ok: false, error: "Make another status the default before deleting this one." } as const;
    const sameCategory = all.filter((s) => s.category === status.category && s.id !== status.id);
    if (sameCategory.length === 0) return { ok: false, error: "A project needs at least one status in each category." } as const;

    const [{ total }] = await tx
      .select({ total: count() })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), eq(tasks.statusId, status.id)));
    let target: (typeof all)[number] | undefined;
    if (total > 0) {
      target = sameCategory.find((s) => s.uuid === moveToUuid);
      if (!target) return { ok: false, error: "Pick a status to move its tasks to." } as const;
      await tx
        .update(tasks)
        .set({ statusId: target.id })
        .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), eq(tasks.statusId, status.id)));
    }
    await tx.delete(statuses).where(eq(statuses.id, status.id));

    // Members' saved filters may name the status; leave them without it rather than filtering on nothing.
    await tx
      .update(projectUserState)
      .set({
        viewPrefs: sql`jsonb_set(${projectUserState.viewPrefs}, '{statuses}', coalesce((select jsonb_agg(v) from jsonb_array_elements(${projectUserState.viewPrefs}->'statuses') v where (v #>> '{}') <> ${status.uuid}), '[]'::jsonb))`,
      })
      .where(and(eq(projectUserState.workspaceId, ws.id), eq(projectUserState.projectId, projectId), sql`jsonb_typeof(${projectUserState.viewPrefs}->'statuses') = 'array'`));

    await recordProjectActivity(tx, ws, project.id, "project.status_deleted", {
      project: project.name,
      status: status.name,
      moved: total,
      to: target?.name ?? null,
    });
    return { ok: true } as const;
  });
}
