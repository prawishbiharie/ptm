import "server-only";
import { unzipSync } from "fflate";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import {
  activityLog,
  comments,
  labels,
  phases,
  projectKeyAliases,
  projectMembers,
  projects,
  sections,
  statuses,
  taskAssignees,
  taskLabels,
  tasks,
  users,
  workspaceMembers,
} from "@/server/db/schema";
import { canEditWorkspace } from "@/lib/roles";
import { keepOnlyMentionsOf, MAX_COMMENT_LENGTH, MAX_RICH_TEXT_LENGTH, type RichText } from "@/lib/rich-text";
import { recurrenceSchema } from "@/lib/recurrence";
import { labelColors } from "@/lib/labels";
import { priorities, statusCategories } from "@/lib/task-fields";
import { recordProjectActivity, recordWorkspaceActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** The biggest file we read, and the most it may unpack to (a zip can hide a very large file). */
export const MAX_IMPORT_BYTES = 100 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 300 * 1024 * 1024;
const MAX_TASKS = 50_000;
const MAX_PROJECTS = 200;
const CHUNK = 500;

// ---- The file -------------------------------------------------------------------------------------------------
// The shape `collect()` in export.ts writes (versions 1 and 2). Everything optional that older files lack has a default,
// and everything is checked again before it reaches the database, because the file is untrusted input.

const text = z.string().max(100_000);
const richText = z.object({ type: z.literal("doc") }).passthrough();

const fileTask = z.object({
  key: z.string().max(40),
  parent: z.string().max(40).nullable().optional(),
  title: text,
  description: richText.nullable().optional(),
  status: z.string().nullable().optional(),
  section: z.string().nullable().optional(),
  phase: z.string().nullable().optional(),
  priority: z.string().optional(),
  position: z.number().optional(),
  recurrence: z.unknown().optional(),
  assignees: z.array(z.string()).optional(),
  dueAt: z.string().nullable().optional(),
  dueHasTime: z.boolean().optional(),
  completedAt: z.string().nullable().optional(),
  labels: z.array(z.string()).optional(),
  createdBy: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  archivedAt: z.string().nullable().optional(),
  comments: z
    .array(
      z.object({
        author: z.string().nullable().optional(),
        body: richText,
        createdAt: z.string().optional(),
        editedAt: z.string().nullable().optional(),
      }),
    )
    .optional(),
  history: z.array(z.object({ at: z.string(), by: z.string().nullable().optional(), action: z.string(), changes: z.record(z.string(), z.unknown()).nullable().optional() })).optional(),
});

const fileProject = z.object({
  id: z.string(),
  name: text,
  key: z.string().max(40),
  description: z.string().nullable().optional(),
  isPrivate: z.boolean().optional(),
  access: z.array(z.string().nullable()).nullable().optional(),
  createdAt: z.string().optional(),
  archivedAt: z.string().nullable().optional(),
  statuses: z.array(z.object({ name: text, category: z.string(), isDefault: z.boolean().optional() })).optional(),
  sections: z.array(z.object({ name: text })).optional(),
  phases: z
    .array(z.object({ name: text, startDate: z.string().nullable().optional(), targetDate: z.string().nullable().optional(), completedAt: z.string().nullable().optional() }))
    .optional(),
  tasks: z.array(fileTask),
  history: z.array(z.object({ at: z.string(), by: z.string().nullable().optional(), action: z.string(), changes: z.record(z.string(), z.unknown()).nullable().optional() })).optional(),
});

const fileSchema = z.object({
  format: z.literal("ptm-workspace-export"),
  version: z.number().int().min(1).max(2),
  workspace: z.object({ name: z.string() }),
  members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
  labels: z.array(z.object({ name: z.string(), color: z.string().optional() })).optional(),
  projects: z.array(fileProject).max(MAX_PROJECTS),
});

type FileData = z.infer<typeof fileSchema>;
type FileProject = z.infer<typeof fileProject>;
type FileTask = z.infer<typeof fileTask>;

/** Reads an upload: a zip from the export (its workspace.json) or the workspace.json itself. */
function parseFile(bytes: Uint8Array): { ok: true; data: FileData } | { ok: false; error: string } {
  if (bytes.length === 0) return { ok: false, error: "That file is empty." };
  if (bytes.length > MAX_IMPORT_BYTES) return { ok: false, error: "That file is too large (100 MB at most)." };
  let raw: Uint8Array = bytes;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const files = unzipSync(bytes, { filter: (file) => file.name === "workspace.json" && file.originalSize <= MAX_UNPACKED_BYTES });
      const found = files["workspace.json"];
      if (!found) return { ok: false, error: "This zip has no workspace.json. Use a zip made by Export." };
      raw = found;
    } catch {
      return { ok: false, error: "That zip could not be read." };
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (typeof parsed !== "object" || parsed === null || (parsed as { format?: unknown }).format !== "ptm-workspace-export") {
    return { ok: false, error: "That is not a PTM export. Choose the zip or workspace.json from Export." };
  }
  const checked = fileSchema.safeParse(parsed);
  if (!checked.success) return { ok: false, error: "That export file is damaged or from a newer version of PTM." };
  const taskCount = checked.data.projects.reduce((sum, p) => sum + p.tasks.length, 0);
  if (taskCount > MAX_TASKS) return { ok: false, error: `That file has more than ${MAX_TASKS.toLocaleString("en-US")} tasks.` };
  return { ok: true, data: checked.data };
}

// ---- Small helpers --------------------------------------------------------------------------------------------

const KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const clip = (value: string, max: number) => value.trim().replace(/\s+/g, " ").slice(0, max);

function date(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const day = (value: string | null | undefined) => (value && DAY.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) ? value : null);

/** A free key: the file's own when it is valid and unused, else the same letters with a number on the end (WEB2). */
function freeKey(wanted: string, name: string, taken: Set<string>): string {
  let base = wanted.toUpperCase();
  if (!KEY_PATTERN.test(base)) base = name.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^[0-9]+/, "").slice(0, 3);
  if (base.length < 2) base = "IMP";
  base = base.slice(0, 10);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, 10 - String(n).length)}${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

type Member = { id: number; uuid: string; email: string };

/** People already in this Workspace, found by email address. Everyone in the file with no match is left out of assignments. */
async function loadPeople(ws: WorkspaceContext, data: FileData) {
  const rows: Member[] = await db
    .select({ id: workspaceMembers.id, uuid: workspaceMembers.uuid, email: users.email })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)));
  const byEmail = new Map(rows.map((m) => [m.email.toLowerCase(), m]));
  const matched = new Map<string, Member>(); // file member id -> member here
  const names = new Map<string, string>(); // file member id -> name
  for (const person of data.members) {
    names.set(person.id, person.name);
    const found = byEmail.get(person.email.toLowerCase());
    if (found) matched.set(person.id, found);
  }
  return { matched, names, allowed: new Set(rows.map((m) => m.uuid)) };
}

async function takenKeys(ws: WorkspaceContext) {
  const [rows, aliases] = await Promise.all([
    db.select({ key: projects.key }).from(projects).where(eq(projects.workspaceId, ws.id)),
    db.select({ key: projectKeyAliases.key }).from(projectKeyAliases).where(eq(projectKeyAliases.workspaceId, ws.id)),
  ]);
  return new Set([...rows.map((r) => r.key), ...aliases.map((r) => r.key)]);
}

// ---- Preview --------------------------------------------------------------------------------------------------

export type ImportPreview = {
  workspaceName: string;
  projects: { id: string; name: string; key: string; newKey: string; tasks: number; comments: number; archived: boolean; isPrivate: boolean }[];
  people: { total: number; matched: number; missing: string[] };
};

export type PreviewResult = { ok: true; preview: ImportPreview } | { ok: false; error: string };

/** What importing this file would do, without writing anything: the projects it holds and how many people it can match. */
export async function previewImport(ws: WorkspaceContext, bytes: Uint8Array): Promise<PreviewResult> {
  if (!canEditWorkspace(ws.role)) return { ok: false, error: "Only an Owner or Admin can import into the Workspace." };
  const parsed = parseFile(bytes);
  if (!parsed.ok) return parsed;
  const { data } = parsed;
  const [people, taken] = await Promise.all([loadPeople(ws, data), takenKeys(ws)]);

  const used = new Set<string>();
  for (const project of data.projects) for (const t of project.tasks) for (const a of t.assignees ?? []) used.add(a);
  const missing = data.members.filter((m) => used.has(m.id) && !people.matched.has(m.id)).map((m) => m.name);

  return {
    ok: true,
    preview: {
      workspaceName: data.workspace.name,
      projects: data.projects.map((p) => {
        const key = freeKey(p.key, p.name, taken);
        taken.add(key);
        return {
          id: p.id,
          name: clip(p.name, 80) || "Untitled project",
          key: p.key,
          newKey: key,
          tasks: p.tasks.length,
          comments: p.tasks.reduce((sum, t) => sum + (t.comments?.length ?? 0), 0),
          archived: !!p.archivedAt,
          isPrivate: !!p.isPrivate,
        };
      }),
      people: { total: data.members.length, matched: people.matched.size, missing },
    },
  };
}

// ---- Import ---------------------------------------------------------------------------------------------------

export type ImportResult =
  | { ok: true; projects: { uuid: string; name: string; key: string; tasks: number }[] }
  | { ok: false; error: string };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const chunks = <T>(items: T[]) => Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) => items.slice(i * CHUNK, (i + 1) * CHUNK));

type Remap = { people: Awaited<ReturnType<typeof loadPeople>>; ws: WorkspaceContext };

/** Points @mentions at the matching people here, and turns any mention of someone not here into plain "@name". */
function remapDoc(doc: RichText, { people }: Remap): RichText {
  const ids = new Map([...people.matched].map(([fileId, member]) => [fileId, member.uuid]));
  const rewrite = (node: Record<string, unknown>): Record<string, unknown> => {
    const attrs = node.attrs as Record<string, unknown> | undefined;
    const next: Record<string, unknown> = { ...node };
    if (node.type === "mention" && attrs && typeof attrs.id === "string" && ids.has(attrs.id)) next.attrs = { ...attrs, id: ids.get(attrs.id) };
    if (Array.isArray(node.content)) next.content = node.content.map((child) => rewrite(child as Record<string, unknown>));
    return next;
  };
  return keepOnlyMentionsOf(rewrite(doc as unknown as Record<string, unknown>) as unknown as RichText, people.allowed);
}

async function importProject(tx: Tx, ws: WorkspaceContext, remap: Remap, project: FileProject, key: string, labelIds: Map<string, number>) {
  const { people } = remap;
  const memberId = (fileId: string | null | undefined) => (fileId ? (people.matched.get(fileId)?.id ?? null) : null) ?? ws.memberId;

  const [created] = await tx
    .insert(projects)
    .values({
      workspaceId: ws.id,
      name: clip(project.name, 80) || "Untitled project",
      key,
      description: project.description ? project.description.slice(0, 2000) : null,
      isPrivate: !!project.isPrivate,
      createdByMemberId: ws.memberId,
      createdAt: date(project.createdAt) ?? new Date(),
      archivedAt: date(project.archivedAt),
    })
    .returning();

  // A private project is open to its listed people (those found here) and to whoever imports it.
  if (project.isPrivate) {
    const ids = new Set<number>([ws.memberId]);
    for (const fileId of project.access ?? []) {
      const found = fileId ? people.matched.get(fileId) : undefined;
      if (found) ids.add(found.id);
    }
    await tx.insert(projectMembers).values([...ids].map((id) => ({ workspaceId: ws.id, projectId: created.id, workspaceMemberId: id })));
  }

  // Statuses: the file's own, with exactly one default.
  const seenStatus = new Set<string>();
  let statusList = (project.statuses ?? [])
    .map((s) => ({ name: clip(s.name, 40), category: s.category as (typeof statusCategories)[number], isDefault: !!s.isDefault }))
    .filter((s) => s.name && (statusCategories as readonly string[]).includes(s.category) && !seenStatus.has(s.name.toLowerCase()) && !!seenStatus.add(s.name.toLowerCase()));
  if (statusList.length === 0) {
    statusList = [
      { name: "To do", category: "not_started", isDefault: true },
      { name: "In progress", category: "active", isDefault: false },
      { name: "Done", category: "done", isDefault: false },
      { name: "Canceled", category: "canceled", isDefault: false },
    ];
  }
  const defaultIndex = Math.max(0, statusList.findIndex((s) => s.isDefault));
  const statusRows = await tx
    .insert(statuses)
    .values(statusList.map((s, i) => ({ workspaceId: ws.id, projectId: created.id, name: s.name, category: s.category, isDefault: i === defaultIndex, position: (i + 1) * 1000 })))
    .returning({ id: statuses.id, name: statuses.name });
  const statusByName = new Map(statusRows.map((s) => [s.name.toLowerCase(), s.id]));
  const defaultStatusId = statusRows.find((s) => s.name === statusList[defaultIndex].name)!.id;

  // Sections and phases.
  const sectionNames = new Map<string, string>();
  for (const s of project.sections ?? []) {
    const name = clip(s.name, 80);
    if (name && !sectionNames.has(name.toLowerCase())) sectionNames.set(name.toLowerCase(), name);
  }
  const sectionRows = sectionNames.size
    ? await tx.insert(sections).values([...sectionNames.values()].map((name, i) => ({ workspaceId: ws.id, projectId: created.id, name, position: (i + 1) * 1000 }))).returning({ id: sections.id, name: sections.name })
    : [];
  const sectionByName = new Map(sectionRows.map((s) => [s.name.toLowerCase(), s.id]));

  const phaseSeen = new Set<string>();
  const phaseValues = (project.phases ?? [])
    .map((p) => ({ name: clip(p.name, 80), start: day(p.startDate), target: day(p.targetDate), completedAt: date(p.completedAt) }))
    .filter((p) => p.name && !phaseSeen.has(p.name.toLowerCase()) && !!phaseSeen.add(p.name.toLowerCase()));
  const phaseRows = phaseValues.length
    ? await tx
        .insert(phases)
        .values(
          phaseValues.map((p, i) => ({
            workspaceId: ws.id,
            projectId: created.id,
            name: p.name,
            startDate: p.start && p.target && p.start > p.target ? null : p.start,
            targetDate: p.target,
            completedAt: p.completedAt,
            position: (i + 1) * 1000,
          })),
        )
        .returning({ id: phases.id, name: phases.name })
    : [];
  const phaseByName = new Map(phaseRows.map((p) => [p.name.toLowerCase(), p.id]));

  // Tasks. Numbers are kept (WEB-12 stays 12) unless they clash or are missing; subtasks go in after their parents.
  const byKey = new Map(project.tasks.map((t) => [t.key, t]));
  const isTop = (t: FileTask) => !t.parent || !byKey.has(t.parent) || !!byKey.get(t.parent)?.parent;
  const numbers = new Map<string, number>();
  const usedNumbers = new Set<number>();
  for (const t of project.tasks) {
    const n = Number(/-(\d{1,9})$/.exec(t.key)?.[1]);
    if (Number.isInteger(n) && n >= 1 && !usedNumbers.has(n)) {
      numbers.set(t.key, n);
      usedNumbers.add(n);
    }
  }
  let next = Math.max(0, ...usedNumbers) + 1;
  for (const t of project.tasks) if (!numbers.has(t.key)) numbers.set(t.key, next++);

  const idOf = new Map<string, number>();
  const taskValue = (t: FileTask, index: number, parentId: number | null) => {
    const hasTime = !!t.dueHasTime;
    let dueAt = date(t.dueAt);
    if (dueAt && !hasTime) dueAt = new Date(`${dueAt.toISOString().slice(0, 10)}T00:00:00Z`);
    const recurrence = dueAt && t.recurrence ? recurrenceSchema.safeParse(t.recurrence) : null;
    const description = t.description ? (remapDoc(t.description as unknown as RichText, remap) as RichText) : null;
    return {
      workspaceId: ws.id,
      projectId: created.id,
      number: numbers.get(t.key)!,
      parentTaskId: parentId,
      sectionId: parentId === null && t.section ? (sectionByName.get(t.section.toLowerCase()) ?? null) : null,
      phaseId: parentId === null && t.phase ? (phaseByName.get(t.phase.toLowerCase()) ?? null) : null,
      statusId: (t.status ? statusByName.get(t.status.toLowerCase()) : undefined) ?? defaultStatusId,
      title: clip(t.title, 500) || "(untitled)",
      description: description && JSON.stringify(description).length <= MAX_RICH_TEXT_LENGTH ? (description as never) : null,
      priority: (priorities as readonly string[]).includes(t.priority ?? "") ? (t.priority as (typeof priorities)[number]) : "none",
      dueAt,
      dueHasTime: !!dueAt && hasTime,
      recurrence: recurrence?.success ? (recurrence.data as never) : null,
      position: Number.isFinite(t.position) ? (t.position as number) : (index + 1) * 1000,
      createdByMemberId: memberId(t.createdBy),
      completedAt: date(t.completedAt),
      createdAt: date(t.createdAt) ?? new Date(),
      updatedAt: date(t.updatedAt) ?? date(t.createdAt) ?? new Date(),
      archivedAt: date(t.archivedAt),
    };
  };

  const tops = project.tasks.filter(isTop);
  for (const part of chunks(tops)) {
    const rows = await tx.insert(tasks).values(part.map((t, i) => taskValue(t, i, null))).returning({ id: tasks.id, number: tasks.number });
    const idByNumber = new Map(rows.map((r) => [r.number, r.id]));
    for (const t of part) idOf.set(t.key, idByNumber.get(numbers.get(t.key)!)!);
  }
  const subs = project.tasks.filter((t) => !isTop(t));
  for (const part of chunks(subs)) {
    const rows = await tx.insert(tasks).values(part.map((t, i) => taskValue(t, i, idOf.get(t.parent!)!))).returning({ id: tasks.id, number: tasks.number });
    const idByNumber = new Map(rows.map((r) => [r.number, r.id]));
    for (const t of part) idOf.set(t.key, idByNumber.get(numbers.get(t.key)!)!);
  }
  await tx.update(projects).set({ nextTaskNumber: next }).where(and(eq(projects.id, created.id), eq(projects.workspaceId, ws.id)));

  // Assignees and labels.
  const assignRows: { workspaceId: number; taskId: number; memberId: number }[] = [];
  const labelRows: { workspaceId: number; taskId: number; labelId: number }[] = [];
  for (const t of project.tasks) {
    const taskId = idOf.get(t.key)!;
    const members = new Set<number>();
    for (const a of t.assignees ?? []) {
      const found = people.matched.get(a);
      if (found) members.add(found.id);
    }
    for (const id of members) assignRows.push({ workspaceId: ws.id, taskId, memberId: id });
    const seen = new Set<number>();
    for (const name of t.labels ?? []) {
      const id = labelIds.get(name.toLowerCase());
      if (id && !seen.has(id)) {
        seen.add(id);
        labelRows.push({ workspaceId: ws.id, taskId, labelId: id });
      }
    }
  }
  for (const part of chunks(assignRows)) await tx.insert(taskAssignees).values(part).onConflictDoNothing();
  for (const part of chunks(labelRows)) await tx.insert(taskLabels).values(part).onConflictDoNothing();

  // Comments. A comment by someone who is not here is kept under the importer's name, with a line saying who wrote it.
  const commentRows: (typeof comments.$inferInsert)[] = [];
  for (const t of project.tasks) {
    for (const c of t.comments ?? []) {
      let body = remapDoc(c.body as unknown as RichText, remap);
      if (JSON.stringify(body).length > MAX_COMMENT_LENGTH) continue;
      const author = c.author ? people.matched.get(c.author) : undefined;
      if (!author) {
        const name = (c.author && people.names.get(c.author)) || "Someone";
        body = { ...body, content: [{ type: "paragraph", content: [{ type: "text", text: `${name} wrote:`, marks: [{ type: "italic" }] }] }, ...(body.content ?? [])] };
      }
      commentRows.push({
        workspaceId: ws.id,
        taskId: idOf.get(t.key)!,
        authorMemberId: author?.id ?? ws.memberId,
        body: body as never,
        createdAt: date(c.createdAt) ?? new Date(),
        editedAt: date(c.editedAt),
      });
    }
  }
  for (const part of chunks(commentRows)) await tx.insert(comments).values(part);

  // History: kept as it was, with the same people where they match and the importer otherwise.
  const history: (typeof activityLog.$inferInsert)[] = [];
  const entry = (entityType: "task" | "project", entityId: number, h: NonNullable<FileTask["history"]>[number]) => {
    const at = date(h.at);
    if (!at || !/^[a-z]+[.][a-z_]+$/.test(h.action)) return;
    const changes = h.changes && JSON.stringify(h.changes).length <= 20_000 ? h.changes : null;
    history.push({ workspaceId: ws.id, entityType, entityId, actorMemberId: memberId(h.by), action: h.action, changes, createdAt: at });
  };
  for (const t of project.tasks) for (const h of t.history ?? []) entry("task", idOf.get(t.key)!, h);
  for (const h of project.history ?? []) entry("project", created.id, h);
  for (const part of chunks(history)) await tx.insert(activityLog).values(part);

  await recordProjectActivity(tx, ws, created.id, "project.imported", { project: created.name });
  return { uuid: created.uuid, name: created.name, key, tasks: project.tasks.length };
}

/**
 * Adds the chosen projects of an export file to this Workspace as new projects. Nothing that exists is changed: a key that is
 * taken gets a number on the end, labels and people are matched by name and email, and a project that fails to import is rolled
 * back whole. Owner and Admin only, like the export.
 */
export async function importWorkspace(ws: WorkspaceContext, bytes: Uint8Array, selected: string[]): Promise<ImportResult> {
  if (!canEditWorkspace(ws.role)) return { ok: false, error: "Only an Owner or Admin can import into the Workspace." };
  const parsed = parseFile(bytes);
  if (!parsed.ok) return parsed;
  const { data } = parsed;
  const chosen = data.projects.filter((p) => selected.includes(p.id));
  if (chosen.length === 0) return { ok: false, error: "Choose at least one project to import." };

  const [people, taken] = await Promise.all([loadPeople(ws, data), takenKeys(ws)]);
  const remap: Remap = { people, ws };

  // Labels used by the chosen projects: the ones that exist (by name) are reused, the rest are created.
  const wanted = new Map<string, { name: string; color: string }>();
  const colorOf = new Map((data.labels ?? []).map((l) => [l.name.toLowerCase(), l.color ?? "neutral"]));
  for (const p of chosen) for (const t of p.tasks) for (const name of t.labels ?? []) {
    const clean = clip(name, 40);
    if (clean) wanted.set(clean.toLowerCase(), { name: clean, color: colorOf.get(clean.toLowerCase()) ?? "neutral" });
  }
  const labelIds = new Map<string, number>();
  if (wanted.size) {
    const names = [...wanted.keys()];
    const existing = await db.select({ id: labels.id, name: labels.name }).from(labels).where(and(eq(labels.workspaceId, ws.id), inArray(sql`lower(${labels.name})`, names)));
    for (const l of existing) labelIds.set(l.name.toLowerCase(), l.id);
    const missing = [...wanted.values()].filter((l) => !labelIds.has(l.name.toLowerCase()));
    if (missing.length) {
      const made = await db
        .insert(labels)
        .values(missing.map((l) => ({ workspaceId: ws.id, name: l.name, color: (labelColors as string[]).includes(l.color) ? l.color : "neutral" })))
        .onConflictDoNothing()
        .returning({ id: labels.id, name: labels.name });
      for (const l of made) labelIds.set(l.name.toLowerCase(), l.id);
      // A label made by someone at the same moment is found again rather than failing.
      const again = missing.filter((l) => !labelIds.has(l.name.toLowerCase())).map((l) => l.name.toLowerCase());
      if (again.length) {
        const rows = await db.select({ id: labels.id, name: labels.name }).from(labels).where(and(eq(labels.workspaceId, ws.id), inArray(sql`lower(${labels.name})`, again)));
        for (const l of rows) labelIds.set(l.name.toLowerCase(), l.id);
      }
    }
  }

  const done: { uuid: string; name: string; key: string; tasks: number }[] = [];
  for (const project of chosen) {
    const key = freeKey(project.key, project.name, taken);
    taken.add(key);
    try {
      done.push(await db.transaction((tx) => importProject(tx, ws, remap, project, key, labelIds)));
    } catch (error) {
      console.error(JSON.stringify({ level: "error", event: "import_project_failed", project: key, message: (error as Error).message }));
      const note = done.length ? ` ${done.length} project${done.length === 1 ? " was" : "s were"} imported before it.` : "";
      return { ok: false, error: `The project “${clip(project.name, 80)}” could not be imported, so it was left out.${note}` };
    }
  }

  await recordWorkspaceActivity(db, ws, "workspace.imported", { projects: done.length, tasks: done.reduce((sum, p) => sum + p.tasks, 0) });
  return { ok: true, projects: done };
}
