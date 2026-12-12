import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { labels, phases, projects, projectTemplates, sections, statuses, taskLabels, tasks } from "@/server/db/schema";
import { addDays } from "@/lib/dates";
import { MAX_TEMPLATES, MAX_TEMPLATE_SUBTASKS, MAX_TEMPLATE_TASKS, templateProblem, templateSnapshotSchema, type TemplateSnapshot } from "@/lib/project-template";
import { findStandardTemplate, standardTemplates } from "@/lib/standard-templates";
import { recordProjectActivity, recordWorkspaceActivity } from "@/server/activity/log";
import { keyTaken } from "./create-project";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** `uuid` is the template's id: a uuid for a saved one, `std:…` for one that ships with PTM (see `src/lib/standard-templates.ts`). */
export type TemplateOption = { uuid: string; name: string; builtIn: boolean };
export type TemplateSummary = {
  uuid: string;
  name: string;
  description: string;
  builtIn: boolean;
  updatedAt: string;
  statusCount: number;
  sectionCount: number;
  phaseCount: number;
  /** Top-level tasks; `subtaskCount` counts the ones under them. */
  taskCount: number;
  subtaskCount: number;
};
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Copies what a new project needs from an existing one: its statuses, sections and open phases and, when asked, its open tasks
 * (not done or canceled; none deleted or archived) with their open subtasks. People, comments and activity stay behind.
 * Due dates become days after the earliest due date, so they can be moved to any start date.
 */
async function snapshotProject(ws: WorkspaceContext, projectId: number, includeTasks: boolean): Promise<Result<{ snapshot: TemplateSnapshot; /** The earliest due date, which a copy keeps as its start so its dates do not move. */ firstDue: string | null }>> {
  const statusRows = await db
    .select({ id: statuses.id, name: statuses.name, category: statuses.category, isDefault: statuses.isDefault })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, ws.id), eq(statuses.projectId, projectId)))
    .orderBy(asc(statuses.position), asc(statuses.id));
  const sectionRows = await db
    .select({ id: sections.id, name: sections.name })
    .from(sections)
    .where(and(eq(sections.workspaceId, ws.id), eq(sections.projectId, projectId)))
    .orderBy(asc(sections.position), asc(sections.id));

  // Open phases only: a finished stage is history, not a plan.
  const phaseRows = await db
    .select({ id: phases.id, name: phases.name, startDate: phases.startDate, targetDate: phases.targetDate })
    .from(phases)
    .where(and(eq(phases.workspaceId, ws.id), eq(phases.projectId, projectId), isNull(phases.completedAt)))
    .orderBy(asc(phases.position), asc(phases.id));
  const phaseDays = phaseRows.flatMap((p) => [p.startDate, p.targetDate]).filter((d): d is string => d !== null);
  const earliestPhaseDay = phaseDays.length ? [...phaseDays].sort()[0] : null;
  const daysFrom = (base: string | null, day: string | null) => (base && day ? Math.max(0, Math.round((Date.parse(day) - Date.parse(base)) / 86_400_000)) : null);
  const withPhases = (base: string | null) => phaseRows.map((p) => ({ name: p.name, startOffset: daysFrom(base, p.startDate), targetOffset: daysFrom(base, p.targetDate) }));

  const snapshot: TemplateSnapshot = {
    statuses: statusRows.map((s) => ({ name: s.name, category: s.category, isDefault: s.isDefault })),
    sections: sectionRows.map((s) => s.name),
    phases: withPhases(earliestPhaseDay),
    tasks: [],
  };
  if (!includeTasks) return { ok: true, snapshot, firstDue: earliestPhaseDay };

  const rows = await db
    .select({
      id: tasks.id,
      parentId: tasks.parentTaskId,
      sectionId: tasks.sectionId,
      phaseId: tasks.phaseId,
      statusId: tasks.statusId,
      title: tasks.title,
      priority: tasks.priority,
      dueAt: tasks.dueAt,
      description: tasks.description,
    })
    .from(tasks)
    .innerJoin(statuses, and(eq(statuses.id, tasks.statusId), eq(statuses.projectId, tasks.projectId)))
    .where(
      and(
        eq(tasks.workspaceId, ws.id),
        eq(tasks.projectId, projectId),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        inArray(statuses.category, ["not_started", "active"]),
      ),
    )
    .orderBy(asc(tasks.position), asc(tasks.id));
  const top = rows.filter((r) => r.parentId === null);
  if (top.length > MAX_TEMPLATE_TASKS) return { ok: false, error: `A template holds at most ${MAX_TEMPLATE_TASKS} tasks. This project has ${top.length} open ones.` };

  const labelRows = rows.length
    ? await db
        .select({ taskId: taskLabels.taskId, name: labels.name })
        .from(taskLabels)
        .innerJoin(labels, and(eq(labels.id, taskLabels.labelId), eq(labels.workspaceId, ws.id)))
        .where(and(eq(taskLabels.workspaceId, ws.id), inArray(taskLabels.taskId, rows.map((r) => r.id))))
    : [];
  const labelsOf = (id: number) => labelRows.filter((l) => l.taskId === id).map((l) => l.name);

  const dues = [...rows.filter((r) => r.dueAt).map((r) => dayOf(r.dueAt!)), ...phaseDays];
  const first = dues.length ? dues.sort()[0] : null;
  snapshot.phases = withPhases(first);
  const offset = (due: Date | null) => (due && first ? Math.round((Date.parse(dayOf(due)) - Date.parse(first)) / 86_400_000) : null);
  const statusIndex = (id: number) => Math.max(0, statusRows.findIndex((s) => s.id === id));

  for (const t of top) {
    const subs = rows.filter((r) => r.parentId === t.id).slice(0, MAX_TEMPLATE_SUBTASKS);
    snapshot.tasks.push({
      title: t.title,
      priority: t.priority,
      statusIndex: statusIndex(t.statusId),
      labels: labelsOf(t.id),
      dueOffset: offset(t.dueAt),
      description: t.description ?? null,
      phaseIndex: t.phaseId === null ? null : (phaseRows.findIndex((p) => p.id === t.phaseId) >= 0 ? phaseRows.findIndex((p) => p.id === t.phaseId) : null),
      sectionIndex: t.sectionId === null ? null : (sectionRows.findIndex((s) => s.id === t.sectionId) >= 0 ? sectionRows.findIndex((s) => s.id === t.sectionId) : null),
      subtasks: subs.map((s) => ({
        title: s.title,
        priority: s.priority,
        statusIndex: statusIndex(s.statusId),
        labels: labelsOf(s.id),
        dueOffset: offset(s.dueAt),
        description: s.description ?? null,
      })),
    });
  }
  return { ok: true, snapshot, firstDue: first };
}

/** Writes a project (with its statuses, sections and tasks) from a snapshot, in the caller's transaction. Due dates start on `startDate`. */
async function insertFromSnapshot(
  tx: Transaction,
  ws: WorkspaceContext,
  input: { name: string; key: string; description: string | null; startDate: string; snapshot: TemplateSnapshot },
) {
  const { snapshot } = input;
  const [project] = await tx
    .insert(projects)
    .values({ workspaceId: ws.id, name: input.name, key: input.key, description: input.description, createdByMemberId: ws.memberId })
    .returning();

  const statusRows = await tx
    .insert(statuses)
    .values(snapshot.statuses.map((s, i) => ({ workspaceId: ws.id, projectId: project.id, name: s.name, category: s.category, isDefault: s.isDefault, position: (i + 1) * 1000 })))
    .returning({ id: statuses.id, position: statuses.position });
  statusRows.sort((a, b) => a.position - b.position);

  const sectionRows = snapshot.sections.length
    ? (
        await tx
          .insert(sections)
          .values(snapshot.sections.map((name, i) => ({ workspaceId: ws.id, projectId: project.id, name, position: (i + 1) * 1000 })))
          .returning({ id: sections.id, position: sections.position })
      ).sort((a, b) => a.position - b.position)
    : [];

  const phaseRows = snapshot.phases.length
    ? (
        await tx
          .insert(phases)
          .values(
            snapshot.phases.map((p, i) => ({
              workspaceId: ws.id,
              projectId: project.id,
              name: p.name,
              startDate: p.startOffset === null ? null : addDays(input.startDate, p.startOffset),
              targetDate: p.targetOffset === null ? null : addDays(input.startDate, p.targetOffset),
              position: (i + 1) * 1000,
            })),
          )
          .returning({ id: phases.id, position: phases.position })
      ).sort((a, b) => a.position - b.position)
    : [];

  const wanted = [...new Set(snapshot.tasks.flatMap((t) => [...t.labels, ...t.subtasks.flatMap((s) => s.labels)]).map((n) => n.toLowerCase()))];
  const labelRows = wanted.length
    ? await tx
        .select({ id: labels.id, name: labels.name })
        .from(labels)
        .where(and(eq(labels.workspaceId, ws.id), inArray(sql`lower(${labels.name})`, wanted)))
    : [];
  const labelId = (name: string) => labelRows.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id;

  let number = 1;
  const due = (offset: number | null) => (offset === null ? null : new Date(`${addDays(input.startDate, offset)}T00:00:00Z`));
  const statusId = (index: number) => (statusRows[index] ?? statusRows[0]).id;

  const topValues = snapshot.tasks.map((t, i) => ({
    workspaceId: ws.id,
    projectId: project.id,
    number: number++,
    sectionId: t.sectionIndex === null ? null : (sectionRows[t.sectionIndex]?.id ?? null),
    phaseId: t.phaseIndex === null ? null : (phaseRows[t.phaseIndex]?.id ?? null),
    statusId: statusId(t.statusIndex),
    title: t.title,
    description: t.description as never,
    priority: t.priority,
    dueAt: due(t.dueOffset),
    dueHasTime: false,
    position: (i + 1) * 1000,
    createdByMemberId: ws.memberId,
  }));
  const created = topValues.length ? await tx.insert(tasks).values(topValues).returning({ id: tasks.id, number: tasks.number }) : [];
  const idOfNumber = new Map(created.map((c) => [c.number, c.id]));

  const subValues = snapshot.tasks.flatMap((t, i) =>
    t.subtasks.map((s, j) => ({
      workspaceId: ws.id,
      projectId: project.id,
      number: number++,
      parentTaskId: idOfNumber.get(topValues[i].number)!,
      statusId: statusId(s.statusIndex),
      title: s.title,
      description: s.description as never,
      priority: s.priority,
      dueAt: due(s.dueOffset),
      dueHasTime: false,
      position: (j + 1) * 1000,
      createdByMemberId: ws.memberId,
    })),
  );
  const createdSubs = subValues.length ? await tx.insert(tasks).values(subValues).returning({ id: tasks.id, number: tasks.number }) : [];

  // Labels, matched by name (a label deleted since the template was saved is simply skipped).
  const links: Array<{ workspaceId: number; taskId: number; labelId: number }> = [];
  snapshot.tasks.forEach((t, i) => {
    for (const name of t.labels) {
      const lid = labelId(name);
      if (lid) links.push({ workspaceId: ws.id, taskId: idOfNumber.get(topValues[i].number)!, labelId: lid });
    }
  });
  let subIndex = 0;
  for (const t of snapshot.tasks) {
    for (const s of t.subtasks) {
      const row = createdSubs.find((c) => c.number === subValues[subIndex].number);
      subIndex++;
      for (const name of s.labels) {
        const lid = labelId(name);
        if (lid && row) links.push({ workspaceId: ws.id, taskId: row.id, labelId: lid });
      }
    }
  }
  if (links.length) await tx.insert(taskLabels).values(links).onConflictDoNothing();

  await tx.update(projects).set({ nextTaskNumber: number }).where(and(eq(projects.id, project.id), eq(projects.workspaceId, ws.id)));
  return project;
}

async function createFromSnapshot(
  ws: WorkspaceContext,
  input: { name: string; key: string; description: string | null; startDate: string; snapshot: TemplateSnapshot },
  /** What to write in the Activity about the new project: "project.duplicated" (with `from`) or "project.created_from_template" (with `template`). */
  activity: { action: string; extra: Record<string, string> },
): Promise<Result<{ uuid: string }>> {
  if (await keyTaken(ws.id, input.key)) return { ok: false, error: `The key ${input.key} is already used in this Workspace.` };
  try {
    const project = await db.transaction(async (tx) => {
      const created = await insertFromSnapshot(tx, ws, input);
      await recordProjectActivity(tx, ws, created.id, activity.action, { project: input.name, ...activity.extra });
      return created;
    });
    return { ok: true, uuid: project.uuid };
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") return { ok: false, error: `The key ${input.key} is already used in this Workspace.` };
    throw error;
  }
}

/** A copy of a project: same statuses and sections, and its open tasks when asked. The caller has checked the member may see the project. */
export async function duplicateProject(
  ws: WorkspaceContext,
  sourceProjectId: number,
  input: { name: string; key: string; description: string | null; includeTasks: boolean },
): Promise<Result<{ uuid: string }>> {
  const snap = await snapshotProject(ws, sourceProjectId, input.includeTasks);
  if (!snap.ok) return snap;
  const [source] = await db.select({ name: projects.name }).from(projects).where(and(eq(projects.workspaceId, ws.id), eq(projects.id, sourceProjectId)));
  // A copy keeps its tasks' due dates as they are.
  return createFromSnapshot(
    ws,
    { name: input.name, key: input.key, description: input.description, startDate: snap.firstDue ?? dayOf(new Date()), snapshot: snap.snapshot },
    { action: "project.duplicated", extra: { from: source?.name ?? "a project" } },
  );
}

const NAME_TAKEN = "A template with that name already exists.";
const isDuplicate = (error: unknown) => (error as { cause?: { code?: string } }).cause?.code === "23505";

/** What a template card and the editor need. `uuid` is a saved template's uuid, or `std:…` for one that ships with PTM. */
export type TemplateDetail = {
  uuid: string;
  name: string;
  description: string;
  builtIn: boolean;
  /** ISO time of the last change; the editor sends it back so a change made elsewhere in between is noticed. */
  updatedAt: string;
  snapshot: TemplateSnapshot;
};

/** A snapshot with one of each status category and nothing else: where a template made from scratch starts. */
export const blankSnapshot = (): TemplateSnapshot => ({
  statuses: [
    { name: "To do", category: "not_started", isDefault: true },
    { name: "In progress", category: "active", isDefault: false },
    { name: "Done", category: "done", isDefault: false },
    { name: "Canceled", category: "canceled", isDefault: false },
  ],
  sections: [],
  phases: [],
  tasks: [],
});

async function checkRoom(ws: WorkspaceContext): Promise<Result> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(projectTemplates).where(eq(projectTemplates.workspaceId, ws.id));
  return n >= MAX_TEMPLATES ? { ok: false, error: `A Workspace keeps at most ${MAX_TEMPLATES} templates.` } : { ok: true };
}

async function insertTemplate(ws: WorkspaceContext, input: { name: string; description: string; snapshot: TemplateSnapshot }, activity: Record<string, string>, action: string): Promise<Result<{ uuid: string }>> {
  const room = await checkRoom(ws);
  if (!room.ok) return room;
  try {
    const uuid = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(projectTemplates)
        .values({ workspaceId: ws.id, name: input.name, description: input.description, data: input.snapshot, createdByMemberId: ws.memberId })
        .returning({ uuid: projectTemplates.uuid });
      await recordWorkspaceActivity(tx, ws, action, { template: input.name, ...activity });
      return row.uuid;
    });
    return { ok: true, uuid };
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, error: NAME_TAKEN };
    throw error;
  }
}

/** Saves a project's setup as a template (Owners and Admins; the caller has checked). */
export async function saveTemplate(ws: WorkspaceContext, projectId: number, name: string, includeTasks: boolean, description = ""): Promise<Result<{ uuid: string }>> {
  const snap = await snapshotProject(ws, projectId, includeTasks);
  if (!snap.ok) return snap;
  const valid = templateSnapshotSchema.safeParse(snap.snapshot);
  if (!valid.success) return { ok: false, error: "This project has too many statuses, sections or phases for a template." };
  const [source] = await db.select({ name: projects.name }).from(projects).where(and(eq(projects.workspaceId, ws.id), eq(projects.id, projectId)));
  return insertTemplate(ws, { name, description, snapshot: valid.data }, { project: source?.name ?? "a project" }, "template.saved");
}

/** A new, empty template (statuses only), or a copy of an existing one when `copyOf` is given. */
export async function createTemplate(ws: WorkspaceContext, input: { name: string; description: string; copyOf?: string }): Promise<Result<{ uuid: string }>> {
  let snapshot = blankSnapshot();
  if (input.copyOf) {
    const source = await getTemplate(ws, input.copyOf);
    if (!source) return { ok: false, error: "That template no longer exists." };
    snapshot = source.snapshot;
  }
  return insertTemplate(ws, { name: input.name, description: input.description, snapshot }, input.copyOf ? { from: input.copyOf } : {}, "template.created");
}

/** A copy of a template (saved or standard) under a free name, "Name copy", "Name copy 2"… */
export async function duplicateTemplate(ws: WorkspaceContext, uuid: string): Promise<Result<{ uuid: string }>> {
  const source = await getTemplate(ws, uuid);
  if (!source) return { ok: false, error: "That template no longer exists." };
  const taken = new Set((await db.select({ name: projectTemplates.name }).from(projectTemplates).where(eq(projectTemplates.workspaceId, ws.id))).map((r) => r.name.toLowerCase()));
  const base = source.name.slice(0, 70);
  let name = `${base} copy`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} copy ${n}`;
  const result = await insertTemplate(ws, { name, description: source.description, snapshot: source.snapshot }, { from: source.name }, "template.duplicated");
  return result;
}

/** One template by id, or null. */
export async function getTemplate(ws: WorkspaceContext, uuid: string): Promise<TemplateDetail | null> {
  const standard = findStandardTemplate(uuid);
  if (standard) return { uuid: standard.id, name: standard.name, description: standard.summary, builtIn: true, updatedAt: new Date(0).toISOString(), snapshot: standard.snapshot };
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) return null;
  const [row] = await db
    .select({ uuid: projectTemplates.uuid, name: projectTemplates.name, description: projectTemplates.description, data: projectTemplates.data, updatedAt: projectTemplates.updatedAt })
    .from(projectTemplates)
    .where(and(eq(projectTemplates.workspaceId, ws.id), eq(projectTemplates.uuid, uuid)));
  if (!row) return null;
  const parsed = templateSnapshotSchema.safeParse(row.data);
  return { uuid: row.uuid, name: row.name, description: row.description, builtIn: false, updatedAt: row.updatedAt.toISOString(), snapshot: parsed.success ? parsed.data : blankSnapshot() };
}

/**
 * Saves the editor's whole template. `expectedUpdatedAt` is the time the editor last saw: when the template has changed since
 * (someone else saved), nothing is written and the person is told to reload, so one admin never silently overwrites another.
 */
export async function updateTemplate(
  ws: WorkspaceContext,
  uuid: string,
  input: { name: string; description: string; snapshot: TemplateSnapshot; expectedUpdatedAt: string },
): Promise<Result<{ updatedAt: string }>> {
  const problem = templateProblem(input.snapshot);
  if (problem) return { ok: false, error: problem };
  try {
    const [row] = await db
      .update(projectTemplates)
      .set({ name: input.name, description: input.description, data: input.snapshot })
      .where(and(eq(projectTemplates.workspaceId, ws.id), eq(projectTemplates.uuid, uuid), // The database keeps microseconds, the browser only milliseconds.
        sql`date_trunc('milliseconds', ${projectTemplates.updatedAt}) = ${input.expectedUpdatedAt}::timestamptz`))
      .returning({ updatedAt: projectTemplates.updatedAt });
    if (row) return { ok: true, updatedAt: row.updatedAt.toISOString() };
  } catch (error) {
    if (isDuplicate(error)) return { ok: false, error: NAME_TAKEN };
    throw error;
  }
  const [exists] = await db.select({ id: projectTemplates.id }).from(projectTemplates).where(and(eq(projectTemplates.workspaceId, ws.id), eq(projectTemplates.uuid, uuid)));
  return { ok: false, error: exists ? "Someone else changed this template. Reload the page to see their version." : "This template was deleted." };
}

export async function listTemplates(ws: WorkspaceContext): Promise<TemplateSummary[]> {
  const rows = await db
    .select({ uuid: projectTemplates.uuid, name: projectTemplates.name, description: projectTemplates.description, data: projectTemplates.data, updatedAt: projectTemplates.updatedAt })
    .from(projectTemplates)
    .where(eq(projectTemplates.workspaceId, ws.id))
    .orderBy(desc(projectTemplates.updatedAt));
  const counts = (data: unknown) => {
    const parsed = templateSnapshotSchema.safeParse(data);
    return parsed.success ? counted(parsed.data) : { statusCount: 0, sectionCount: 0, phaseCount: 0, taskCount: 0, subtaskCount: 0 };
  };
  const saved = rows.map((r) => ({ uuid: r.uuid, name: r.name, description: r.description, builtIn: false, updatedAt: r.updatedAt.toISOString(), ...counts(r.data) }));
  // The Workspace's own first, then the ones that come with PTM.
  return [...saved, ...standardTemplates.map((t) => ({ uuid: t.id, name: t.name, description: t.summary, builtIn: true, updatedAt: new Date(0).toISOString(), ...counted(t.snapshot) }))];
}

/** Just the names, for the New project dialog's "Start from" list (it is loaded with every page, so it stays light). */
export async function listTemplateOptions(ws: WorkspaceContext): Promise<TemplateOption[]> {
  const rows = await db
    .select({ uuid: projectTemplates.uuid, name: projectTemplates.name })
    .from(projectTemplates)
    .where(eq(projectTemplates.workspaceId, ws.id))
    .orderBy(asc(sql`lower(${projectTemplates.name})`));
  return [...rows.map((r) => ({ ...r, builtIn: false })), ...standardTemplates.map((t) => ({ uuid: t.id, name: t.name, builtIn: true }))];
}

function counted(snapshot: TemplateSnapshot) {
  return {
    statusCount: snapshot.statuses.length,
    sectionCount: snapshot.sections.length,
    phaseCount: snapshot.phases.length,
    taskCount: snapshot.tasks.length,
    subtaskCount: snapshot.tasks.reduce((n, t) => n + t.subtasks.length, 0),
  };
}

export async function deleteTemplate(ws: WorkspaceContext, uuid: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(projectTemplates)
      .where(and(eq(projectTemplates.workspaceId, ws.id), eq(projectTemplates.uuid, uuid)))
      .returning({ name: projectTemplates.name });
    if (deleted) await recordWorkspaceActivity(tx, ws, "template.deleted", { template: deleted.name });
  });
}

/** A new project from a saved template. */
export async function createFromTemplate(
  ws: WorkspaceContext,
  templateUuid: string,
  input: { name: string; key: string; description: string | null; startDate: string },
): Promise<Result<{ uuid: string }>> {
  const standard = findStandardTemplate(templateUuid);
  if (standard) return createFromSnapshot(ws, { ...input, snapshot: standard.snapshot }, { action: "project.created_from_template", extra: { template: standard.name } });
  const [row] = await db
    .select({ data: projectTemplates.data, name: projectTemplates.name })
    .from(projectTemplates)
    .where(and(eq(projectTemplates.workspaceId, ws.id), eq(projectTemplates.uuid, templateUuid)));
  if (!row) return { ok: false, error: "That template no longer exists." };
  const parsed = templateSnapshotSchema.safeParse(row.data);
  if (!parsed.success) return { ok: false, error: "That template is damaged. Save it again." };
  return createFromSnapshot(ws, { ...input, snapshot: parsed.data }, { action: "project.created_from_template", extra: { template: row.name } });
}
