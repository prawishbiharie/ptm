import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { comments, labels, phases, projects, sections, statuses, taskAssignees, taskLabels, tasks, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { canEditWorkspace } from "@/lib/roles";
import { plainText, type RichText } from "@/lib/rich-text";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type ExportFormat = "json" | "csv";

/** The file format version. Raise it when the shape changes in a way a reader must notice. */
const EXPORT_VERSION = 1;

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/**
 * Everything in the Workspace that is still live, as one plain object: people, labels, and for every
 * project (archived ones included) its statuses, sections, phases, tasks, subtasks and comments. Things in the
 * Trash are left out. Ids are the public ids; names and keys are written out beside them so the file
 * reads on its own. Passwords, sessions, email settings and the history log are never included.
 */
async function collect(ws: WorkspaceContext) {
  const [workspace] = await db
    .select({ uuid: workspaces.uuid, name: workspaces.name, createdAt: workspaces.createdAt })
    .from(workspaces)
    .where(and(eq(workspaces.id, ws.id), isNull(workspaces.deletedAt)));
  if (!workspace) throw new Error("That Workspace is not available.");

  const [memberRows, labelRows, projectRows, statusRows, sectionRows, phaseRows, taskRows, taskLabelRows, commentRows, assigneeRows] = await Promise.all([
    db
      .select({
        id: workspaceMembers.id,
        uuid: workspaceMembers.uuid,
        name: users.name,
        email: users.email,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.joinedAt,
        removedAt: workspaceMembers.removedAt,
      })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, ws.id))
      .orderBy(asc(workspaceMembers.id)),
    db.select().from(labels).where(eq(labels.workspaceId, ws.id)).orderBy(asc(labels.id)),
    db.select().from(projects).where(and(eq(projects.workspaceId, ws.id), isNull(projects.deletedAt))).orderBy(asc(projects.id)),
    db.select().from(statuses).where(eq(statuses.workspaceId, ws.id)).orderBy(asc(statuses.position), asc(statuses.id)),
    db.select().from(sections).where(eq(sections.workspaceId, ws.id)).orderBy(asc(sections.position), asc(sections.id)),
    db.select().from(phases).where(eq(phases.workspaceId, ws.id)).orderBy(asc(phases.position), asc(phases.id)),
    db.select().from(tasks).where(and(eq(tasks.workspaceId, ws.id), isNull(tasks.deletedAt))).orderBy(asc(tasks.number)),
    db.select().from(taskLabels).where(eq(taskLabels.workspaceId, ws.id)),
    db.select().from(comments).where(and(eq(comments.workspaceId, ws.id), isNull(comments.deletedAt))).orderBy(asc(comments.createdAt), asc(comments.id)),
    db.select().from(taskAssignees).where(eq(taskAssignees.workspaceId, ws.id)).orderBy(asc(taskAssignees.createdAt), asc(taskAssignees.memberId)),
  ]);

  const memberById = new Map(memberRows.map((m) => [m.id, m]));
  const memberUuid = (id: number | null) => (id === null ? null : (memberById.get(id)?.uuid ?? null));
  const labelById = new Map(labelRows.map((l) => [l.id, l]));
  const statusById = new Map(statusRows.map((s) => [s.id, s]));
  const sectionById = new Map(sectionRows.map((s) => [s.id, s]));
  const phaseById = new Map(phaseRows.map((s) => [s.id, s]));
  const projectById = new Map(projectRows.map((p) => [p.id, p]));
  const taskById = new Map(taskRows.map((t) => [t.id, t]));

  const labelNamesByTask = new Map<number, string[]>();
  for (const row of taskLabelRows) {
    const name = labelById.get(row.labelId)?.name;
    if (name) labelNamesByTask.set(row.taskId, [...(labelNamesByTask.get(row.taskId) ?? []), name]);
  }
  const assigneesByTask = new Map<number, string[]>();
  for (const row of assigneeRows) {
    const uuid = memberUuid(row.memberId);
    if (uuid) assigneesByTask.set(row.taskId, [...(assigneesByTask.get(row.taskId) ?? []), uuid]);
  }
  const commentsByTask = new Map<number, typeof commentRows>();
  for (const row of commentRows) commentsByTask.set(row.taskId, [...(commentsByTask.get(row.taskId) ?? []), row]);

  const keyOf = (task: (typeof taskRows)[number]) => `${projectById.get(task.projectId)?.key ?? "?"}-${task.number}`;

  const exportedTasks = taskRows
    .filter((t) => projectById.has(t.projectId))
    .map((t) => {
      const parent = t.parentTaskId === null ? null : taskById.get(t.parentTaskId);
      return {
        id: t.uuid,
        key: keyOf(t),
        projectId: projectById.get(t.projectId)!.uuid,
        parent: parent ? keyOf(parent) : null,
        title: t.title,
        description: t.description as RichText | null,
        status: statusById.get(t.statusId)?.name ?? null,
        section: t.sectionId === null ? null : (sectionById.get(t.sectionId)?.name ?? null),
        phase: t.phaseId === null ? null : (phaseById.get(t.phaseId)?.name ?? null),
        priority: t.priority,
        assignees: assigneesByTask.get(t.id) ?? [],
        dueAt: iso(t.dueAt),
        dueHasTime: t.dueHasTime,
        completedAt: iso(t.completedAt),
        labels: labelNamesByTask.get(t.id) ?? [],
        createdBy: memberUuid(t.createdByMemberId),
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        archivedAt: iso(t.archivedAt),
        comments: (commentsByTask.get(t.id) ?? []).map((c) => ({
          id: c.uuid,
          author: memberUuid(c.authorMemberId),
          body: c.body as RichText,
          createdAt: c.createdAt.toISOString(),
          editedAt: iso(c.editedAt),
        })),
      };
    });

  return {
    format: "ptm-workspace-export",
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    workspace: { id: workspace.uuid, name: workspace.name, createdAt: workspace.createdAt.toISOString() },
    members: memberRows.map((m) => ({
      id: m.uuid,
      name: m.name,
      email: m.email,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
      removedAt: iso(m.removedAt),
    })),
    labels: labelRows.map((l) => ({ id: l.uuid, name: l.name, color: l.color })),
    projects: projectRows.map((p) => ({
      id: p.uuid,
      name: p.name,
      key: p.key,
      description: p.description,
      createdAt: p.createdAt.toISOString(),
      archivedAt: iso(p.archivedAt),
      statuses: statusRows
        .filter((s) => s.projectId === p.id)
        .map((s) => ({ id: s.uuid, name: s.name, category: s.category, isDefault: s.isDefault })),
      sections: sectionRows.filter((s) => s.projectId === p.id).map((s) => ({ id: s.uuid, name: s.name })),
      phases: phaseRows
        .filter((s) => s.projectId === p.id)
        .map((s) => ({ id: s.uuid, name: s.name, startDate: s.startDate, targetDate: s.targetDate, completedAt: iso(s.completedAt) })),
      tasks: exportedTasks.filter((t) => t.projectId === p.uuid),
    })),
  };
}

type WorkspaceData = Awaited<ReturnType<typeof collect>>;

/**
 * One CSV cell. Quotes and line breaks are escaped the standard way, and a cell that starts with
 * `=`, `+`, `-` or `@` gets a leading apostrophe so a spreadsheet shows it as text instead of running it as a formula.
 */
function cell(value: string | number | null): string {
  let text = value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The tasks as a spreadsheet: one row per task or subtask, descriptions as plain text. */
function toCsv(data: WorkspaceData): string {
  const people = new Map(data.members.map((m) => [m.id, m.name]));
  const header = ["Key", "Project", "Parent", "Title", "Status", "Section", "Phase", "Priority", "Assignees", "Due", "Completed", "Labels", "Created", "Created by", "Comments", "Description"];
  const lines = [header.map(cell).join(",")];
  for (const project of data.projects) {
    for (const t of project.tasks) {
      lines.push(
        [
          t.key,
          project.name,
          t.parent,
          t.title,
          t.status,
          t.section,
          t.phase,
          t.priority === "none" ? "" : t.priority,
          t.assignees.map((id) => people.get(id) ?? "").filter(Boolean).join("; "),
          t.dueAt ? (t.dueHasTime ? t.dueAt : t.dueAt.slice(0, 10)) : "",
          t.completedAt,
          t.labels.join("; "),
          t.createdAt,
          t.createdBy ? (people.get(t.createdBy) ?? "") : "",
          t.comments.length,
          t.description ? plainText(t.description, 100_000) : "",
        ]
          .map(cell)
          .join(","),
      );
    }
  }
  // The byte order mark makes Excel read the file as UTF-8.
  return `﻿${lines.join("\r\n")}\r\n`;
}

export type ExportResult = { ok: true; filename: string; contentType: string; body: string } | { ok: false; error: string };

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "workspace";

/**
 * Builds the Workspace export file. Owner and Admin only: it holds every project (private ones too)
 * and everyone's email address. Each export is written to the Workspace's history.
 */
export async function exportWorkspace(ws: WorkspaceContext, format: ExportFormat): Promise<ExportResult> {
  if (!canEditWorkspace(ws.role)) return { ok: false, error: "Only an Owner or Admin can export the Workspace." };
  const data = await collect(ws);
  await recordWorkspaceActivity(db, ws, "workspace.exported", { format });
  const day = data.exportedAt.slice(0, 10);
  const base = `${slug(data.workspace.name)}-${day}`;
  return format === "csv"
    ? { ok: true, filename: `${base}-tasks.csv`, contentType: "text/csv; charset=utf-8", body: toCsv(data) }
    : { ok: true, filename: `${base}.json`, contentType: "application/json; charset=utf-8", body: JSON.stringify(data, null, 2) };
}
