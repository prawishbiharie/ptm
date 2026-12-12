import "server-only";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { phases, projects, statuses, tasks } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import { positionAt } from "@/server/tasks/position";
import { cleanPhaseName, type PhaseProgress, type PhaseSummary } from "@/lib/phases";
import type { WorkspaceContext } from "@/server/workspaces/context";

const summary = {
  uuid: phases.uuid,
  name: phases.name,
  startDate: phases.startDate,
  targetDate: phases.targetDate,
  completedAt: phases.completedAt,
};

type PhaseRow = { uuid: string; name: string; startDate: string | null; targetDate: string | null; completedAt: Date | null };
const toSummary = (r: PhaseRow): PhaseSummary => ({ uuid: r.uuid, name: r.name, startDate: r.startDate, targetDate: r.targetDate, completed: r.completedAt !== null });

/** Open phases first (soonest target date first, undated last, then the order they were added), completed ones after. */
const displayOrder = [asc(sql`${phases.completedAt} is not null`), asc(sql`${phases.targetDate} is null`), asc(phases.targetDate), asc(phases.position), asc(phases.id)];

/** The phases of a project in display order. */
export async function listPhases(ws: WorkspaceContext, projectId: number): Promise<PhaseSummary[]> {
  const rows = await db
    .select(summary)
    .from(phases)
    .where(and(eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)))
    .orderBy(...displayOrder);
  return rows.map(toSummary);
}

/** Every phase of the Workspace with its project's public id, for quick-add's `^phase`. The caller keeps only the projects the member can see. */
export async function listWorkspacePhases(ws: WorkspaceContext) {
  return db
    .select({ uuid: phases.uuid, name: phases.name, projectUuid: projects.uuid })
    .from(phases)
    .innerJoin(projects, and(eq(projects.id, phases.projectId), eq(projects.workspaceId, phases.workspaceId)))
    .where(and(eq(phases.workspaceId, ws.id), isNull(phases.completedAt)))
    .orderBy(asc(projects.id), asc(phases.position), asc(phases.id));
}

/** The phases with progress: top-level tasks that are not deleted, archived or canceled, and how many of them are done. */
export async function listPhaseProgress(ws: WorkspaceContext, projectId: number): Promise<PhaseProgress[]> {
  const [list, counts] = await Promise.all([
    listPhases(ws, projectId),
    db
      .select({
        uuid: phases.uuid,
        total: sql<number>`count(*)::int`,
        done: sql<number>`count(*) filter (where ${statuses.category} = 'done')::int`,
      })
      .from(tasks)
      .innerJoin(phases, and(eq(phases.id, tasks.phaseId), eq(phases.projectId, tasks.projectId)))
      .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
      .where(
        and(
          eq(tasks.workspaceId, ws.id),
          eq(tasks.projectId, projectId),
          isNull(tasks.parentTaskId),
          isNull(tasks.deletedAt),
          isNull(tasks.archivedAt),
          ne(statuses.category, "canceled"),
        ),
      )
      .groupBy(phases.uuid),
  ]);
  const byUuid = new Map(counts.map((c) => [c.uuid, c]));
  return list.map((p) => ({ ...p, total: byUuid.get(p.uuid)?.total ?? 0, done: byUuid.get(p.uuid)?.done ?? 0 }));
}

type Dates = { startDate: string | null; targetDate: string | null };

const sameName = (projectId: number, name: string) => sql`${phases.projectId} = ${projectId} and lower(${phases.name}) = lower(${name})`;

/** Adds a phase at the end. Returns null when the project already has a phase with that name (ignoring case). */
export async function createPhase(ws: WorkspaceContext, projectId: number, rawName: string, dates: Dates): Promise<PhaseSummary | null> {
  const name = cleanPhaseName(rawName);
  return db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: phases.id }).from(phases).where(and(eq(phases.workspaceId, ws.id), sameName(projectId, name)));
    if (taken) return null;
    const [last] = await tx
      .select({ position: phases.position })
      .from(phases)
      .where(and(eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)))
      .orderBy(desc(phases.position))
      .limit(1);
    const [created] = await tx
      .insert(phases)
      .values({ workspaceId: ws.id, projectId, name, ...dates, position: (last?.position ?? 0) + 1000 })
      .returning(summary);
    return toSummary(created);
  });
}

/** Changes a phase's name and dates: "ok", "missing" (not in this project) or "taken" (another phase has the name). */
export async function updatePhase(ws: WorkspaceContext, projectId: number, phaseUuid: string, rawName: string, dates: Dates) {
  const name = cleanPhaseName(rawName);
  return db.transaction(async (tx) => {
    const [phase] = await tx
      .select({ id: phases.id })
      .from(phases)
      .where(and(eq(phases.uuid, phaseUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)));
    if (!phase) return "missing" as const;
    const [taken] = await tx
      .select({ id: phases.id })
      .from(phases)
      .where(and(eq(phases.workspaceId, ws.id), sameName(projectId, name), sql`${phases.id} <> ${phase.id}`));
    if (taken) return "taken" as const;
    await tx.update(phases).set({ name, ...dates }).where(eq(phases.id, phase.id));
    return "ok" as const;
  });
}

/** Moves one task into another phase (or none), writing its history. Positions are kept. */
async function putTaskInPhase(
  tx: Pick<typeof db, "update" | "insert" | "select">,
  ws: WorkspaceContext,
  taskId: number,
  from: { id: number | null; name: string | null },
  to: { id: number | null; name: string | null },
) {
  await tx.update(tasks).set({ phaseId: to.id }).where(eq(tasks.id, taskId));
  await recordTaskActivity(tx, ws, taskId, "task.phase_changed", { from: from.name, to: to.name });
}

/**
 * Completes a phase. Its open tasks (not Done or Canceled) either stay in it (`moveOpenToUuid` null) or move to
 * another open phase of the project. Returns "ok", "missing", or "target" when the destination is not an open phase of the project.
 */
export async function completePhase(ws: WorkspaceContext, projectId: number, phaseUuid: string, moveOpenToUuid: string | null) {
  return db.transaction(async (tx) => {
    const [phase] = await tx
      .select({ id: phases.id, name: phases.name })
      .from(phases)
      .where(and(eq(phases.uuid, phaseUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)));
    if (!phase) return "missing" as const;

    if (moveOpenToUuid) {
      const [target] = await tx
        .select({ id: phases.id, name: phases.name })
        .from(phases)
        .where(
          and(eq(phases.uuid, moveOpenToUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId), isNull(phases.completedAt), ne(phases.id, phase.id)),
        );
      if (!target) return "target" as const;
      const open = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
        .where(
          and(
            eq(tasks.workspaceId, ws.id),
            eq(tasks.projectId, projectId),
            eq(tasks.phaseId, phase.id),
            isNull(tasks.deletedAt),
            isNull(tasks.archivedAt),
            inArray(statuses.category, ["not_started", "active"]),
          ),
        );
      for (const t of open) await putTaskInPhase(tx, ws, t.id, phase, target);
    }
    await tx.update(phases).set({ completedAt: new Date() }).where(eq(phases.id, phase.id));
    return "ok" as const;
  });
}

/** Opens a completed phase again. Returns false when it is not in this project. */
export async function reopenPhase(ws: WorkspaceContext, projectId: number, phaseUuid: string) {
  const rows = await db
    .update(phases)
    .set({ completedAt: null })
    .where(and(eq(phases.uuid, phaseUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)))
    .returning({ id: phases.id });
  return rows.length > 0;
}

/** Deletes a phase. Its tasks stay in the project, without a phase. Returns false when it is not in this project. */
export async function deletePhase(ws: WorkspaceContext, projectId: number, phaseUuid: string) {
  return db.transaction(async (tx) => {
    const [phase] = await tx
      .select({ id: phases.id, name: phases.name })
      .from(phases)
      .where(and(eq(phases.uuid, phaseUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)));
    if (!phase) return false;
    const inIt = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, ws.id), eq(tasks.phaseId, phase.id)));
    for (const t of inIt) await putTaskInPhase(tx, ws, t.id, phase, { id: null, name: null });
    await tx.delete(phases).where(eq(phases.id, phase.id));
    return true;
  });
}

/**
 * Puts a top-level task in a phase (or in none, with null) and writes it to the task's history. With `place`, the task also
 * takes a spot among the phase's tasks, as `setTaskSection` does for sections. Returns false when the task is not a top-level
 * task of this project, or the phase or the anchor task is not in it.
 */
export async function setTaskPhase(
  ws: WorkspaceContext,
  projectId: number,
  taskUuid: string,
  phaseUuid: string | null,
  place?: { beforeTaskUuid: string | null },
) {
  return db.transaction(async (tx) => {
    const [task] = await tx
      .select({ id: tasks.id, phaseId: tasks.phaseId })
      .from(tasks)
      .where(
        and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt), isNull(tasks.parentTaskId)),
      );
    if (!task) return false;

    let target: { id: number; name: string } | null = null;
    if (phaseUuid) {
      const [found] = await tx
        .select({ id: phases.id, name: phases.name })
        .from(phases)
        .where(and(eq(phases.uuid, phaseUuid), eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId)));
      if (!found) return false;
      target = found;
    }
    const changed = (target?.id ?? null) !== task.phaseId;

    let position: number | undefined;
    if (place) {
      const siblings = await tx
        .select({ id: tasks.id, uuid: tasks.uuid, position: tasks.position })
        .from(tasks)
        .where(
          and(
            eq(tasks.workspaceId, ws.id),
            eq(tasks.projectId, projectId),
            target ? eq(tasks.phaseId, target.id) : isNull(tasks.phaseId),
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
      if (siblings.length > 0) position = await positionAt(tx, siblings, index);
    }
    if (!changed && position === undefined) return true;

    let from: string | null = null;
    if (task.phaseId !== null) {
      const [current] = await tx.select({ name: phases.name }).from(phases).where(eq(phases.id, task.phaseId));
      from = current?.name ?? null;
    }
    await tx
      .update(tasks)
      .set({ phaseId: target?.id ?? null, ...(position === undefined ? {} : { position }) })
      .where(eq(tasks.id, task.id));
    if (changed) await recordTaskActivity(tx, ws, task.id, "task.phase_changed", { from, to: target?.name ?? null });
    return true;
  });
}
