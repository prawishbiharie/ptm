import "server-only";
import { strToU8, zipSync } from "fflate";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { activityLog, comments, labels, phases, projectKeyAliases, projectMembers, projects, sections, statuses, taskAssignees, taskLabels, tasks, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { canEditWorkspace } from "@/lib/roles";
import { describeActivity, describeWorkspaceActivity, type ActivityChanges } from "@/lib/activity";
import { plainText, type RichText } from "@/lib/rich-text";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

export type ExportFormat = "json" | "csv" | "zip";

/** The file format version. Raise it when the shape changes in a way a reader must notice. */
const EXPORT_VERSION = 2;

const iso = (date: Date | null) => (date ? date.toISOString() : null);

/**
 * Everything in the Workspace that is still live, as one plain object: people, labels, and for every
 * project (archived ones included) its access, statuses, sections, phases, tasks, subtasks, comments and history.
 * Things in the Trash are left out. Ids are the public ids; names and keys are written out beside them so the file
 * reads on its own. Lists are in a fixed order: projects by key, statuses, sections and phases as the project shows
 * them, tasks by status, then manual order, with subtasks right under their parent. Passwords, sessions, email
 * settings and private plans (My Day, reminders) are never included.
 */
async function collect(ws: WorkspaceContext) {
  const [workspace] = await db
    .select({ uuid: workspaces.uuid, name: workspaces.name, createdAt: workspaces.createdAt })
    .from(workspaces)
    .where(and(eq(workspaces.id, ws.id), isNull(workspaces.deletedAt)));
  if (!workspace) throw new Error("That Workspace is not available.");

  const [memberRows, labelRows, projectRows, statusRows, sectionRows, phaseRows, taskRows, taskLabelRows, commentRows, assigneeRows, aliasRows, accessRows, activityRows] = await Promise.all([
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
    db.select().from(projectKeyAliases).where(eq(projectKeyAliases.workspaceId, ws.id)).orderBy(asc(projectKeyAliases.createdAt)),
    db.select().from(projectMembers).where(eq(projectMembers.workspaceId, ws.id)),
    db.select().from(activityLog).where(eq(activityLog.workspaceId, ws.id)).orderBy(asc(activityLog.createdAt), asc(activityLog.id)),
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

  // History, grouped by what it is about: a task, a project, or the Workspace itself.
  const historyOf = new Map<string, ReturnType<typeof historyEntry>[]>();
  function historyEntry(row: (typeof activityRows)[number]) {
    const changes = (row.changes ?? null) as Record<string, unknown> | null;
    return {
      at: row.createdAt.toISOString(),
      by: memberUuid(row.actorMemberId),
      action: row.action,
      changes,
      text: row.entityType === "task" ? describeActivity(row.action, changes as ActivityChanges | null) : describeWorkspaceActivity(row.action, changes),
    };
  }
  for (const row of activityRows) {
    const key = `${row.entityType}:${row.entityId}`;
    historyOf.set(key, [...(historyOf.get(key) ?? []), historyEntry(row)]);
  }

  // A status's place in its project's workflow, for sorting tasks.
  const statusRank = new Map<number, number>();
  for (const project of projectRows) {
    statusRows.filter((st) => st.projectId === project.id).forEach((st, index) => statusRank.set(st.id, index));
  }

  const keyOf = (task: (typeof taskRows)[number]) => `${projectById.get(task.projectId)?.key ?? "?"}-${task.number}`;

  // Top-level tasks by status, then manual order; each followed by its subtasks in their own order.
  const byOrder = (a: (typeof taskRows)[number], b: (typeof taskRows)[number]) =>
    (statusRank.get(a.statusId) ?? 0) - (statusRank.get(b.statusId) ?? 0) || a.position - b.position || a.number - b.number;
  const subtasksOf = new Map<number, typeof taskRows>();
  for (const t of taskRows) if (t.parentTaskId !== null) subtasksOf.set(t.parentTaskId, [...(subtasksOf.get(t.parentTaskId) ?? []), t]);
  const orderedTaskRows = taskRows
    .filter((t) => t.parentTaskId === null)
    .sort(byOrder)
    .flatMap((t) => [t, ...(subtasksOf.get(t.id) ?? []).sort((a, b) => a.position - b.position || a.number - b.number)]);

  const exportedTasks = orderedTaskRows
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
        position: t.position,
        recurrence: t.recurrence,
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
        history: historyOf.get(`task:${t.id}`) ?? [],
      };
    });

  const sortedProjects = [...projectRows].sort((a, b) => a.key.localeCompare(b.key));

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
    projects: sortedProjects.map((p) => ({
      id: p.uuid,
      name: p.name,
      key: p.key,
      previousKeys: aliasRows.filter((a) => a.projectId === p.id).map((a) => a.key),
      description: p.description,
      // A private project is open only to the members listed here; any other project is open to the whole Workspace.
      isPrivate: p.isPrivate,
      access: p.isPrivate ? accessRows.filter((a) => a.projectId === p.id).map((a) => memberUuid(a.workspaceMemberId)) : null,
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
      history: historyOf.get(`project:${p.id}`) ?? [],
    })),
    history: historyOf.get(`workspace:${ws.id}`) ?? [],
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

type ExportMember = WorkspaceData["members"][number];
type ExportProject = WorkspaceData["projects"][number];

/** The tasks of the given projects as a spreadsheet: one row per task or subtask, in export order, descriptions as plain text. */
function toCsv(members: ExportMember[], projects: ExportProject[]): string {
  const people = new Map(members.map((m) => [m.id, m.name]));
  const header = ["Key", "Project", "Parent", "Title", "Status", "Section", "Phase", "Priority", "Assignees", "Due", "Completed", "Labels", "Created", "Created by", "Comments", "Description"];
  const lines = [header.map(cell).join(",")];
  for (const project of projects) {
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
  return `\ufeff${lines.join("\r\n")}\r\n`;
}

/** A small spreadsheet from a header and rows (people, labels). */
function table(header: string[], rows: (string | number | null)[][]): string {
  return `\ufeff${[header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

export type ExportResult = { ok: true; filename: string; contentType: string; body: string | Uint8Array } | { ok: false; error: string };

const slug = (name: string, fallback = "workspace") => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || fallback;

/** The note at the top of the zip: what is in it and how to read it. */
function readme(data: WorkspaceData): string {
  const tasks = data.projects.reduce((sum, p) => sum + p.tasks.length, 0);
  return `PTM export of the Workspace "${data.workspace.name}"
Exported ${data.exportedAt} (file format version ${data.version}).
${data.projects.length} projects, ${tasks} tasks and subtasks, ${data.members.length} people.

What is in here
  workspace.json          Everything in one file: people, labels, every project with its statuses, sections,
                          phases, tasks, subtasks, comments and change history. Start here if you want it all.
  members.csv, labels.csv People and labels as spreadsheets.
  projects/<KEY>-<name>/  One folder per project, sorted by key (archived projects are under projects/archived/):
    project.json          The project's details: access, statuses, sections, phases, change history.
    tasks.json            Its tasks with subtasks nested under their parent, rich-text descriptions, comments
                          and each task's change history.
    tasks.csv             The same tasks as a spreadsheet (descriptions as plain text), sorted by status and then by
                          the order shown in the project.

Not included: things in the Trash, passwords, sessions, email settings, and private plans (My Day, reminders).
Keep this file safe: it holds every project, private ones too, and everyone's email address.
`;
}

/** The zip: workspace.json, readme, people and labels, and one folder per project. */
function toZip(data: WorkspaceData): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "README.txt": strToU8(readme(data)),
    "workspace.json": strToU8(json(data)),
    "members.csv": strToU8(table(["Name", "Email", "Role", "Joined", "Removed"], data.members.map((m) => [m.name, m.email, m.role, m.joinedAt, m.removedAt]))),
    "labels.csv": strToU8(table(["Name", "Color"], data.labels.map((l) => [l.name, l.color]))),
  };
  for (const project of data.projects) {
    const folder = `projects/${project.archivedAt ? "archived/" : ""}${project.key}-${slug(project.name, "project")}`;
    const { tasks, ...details } = project;
    // Subtasks sit inside their parent here; the flat list (with `parent`) is in workspace.json.
    const nested = tasks.filter((t) => t.parent === null).map((t) => ({ ...t, subtasks: tasks.filter((s) => s.parent === t.key) }));
    files[`${folder}/project.json`] = strToU8(json({ format: "ptm-project-export", version: data.version, exportedAt: data.exportedAt, ...details }));
    files[`${folder}/tasks.json`] = strToU8(json({ project: project.key, tasks: nested }));
    files[`${folder}/tasks.csv`] = strToU8(toCsv(data.members, [project]));
  }
  return zipSync(files, { level: 6 });
}

/**
 * Builds the Workspace export file: a zip (everything, split by project), the single JSON, or the tasks as a CSV.
 * Owner and Admin only: it holds every project (private ones too) and everyone's email address. Each export is
 * written to the Workspace's history.
 */
export async function exportWorkspace(ws: WorkspaceContext, format: ExportFormat): Promise<ExportResult> {
  if (!canEditWorkspace(ws.role)) return { ok: false, error: "Only an Owner or Admin can export the Workspace." };
  const data = await collect(ws);
  await recordWorkspaceActivity(db, ws, "workspace.exported", { format });
  const base = `${slug(data.workspace.name)}-${data.exportedAt.slice(0, 10)}`;
  if (format === "zip") return { ok: true, filename: `${base}.zip`, contentType: "application/zip", body: toZip(data) };
  return format === "csv"
    ? { ok: true, filename: `${base}-tasks.csv`, contentType: "text/csv; charset=utf-8", body: toCsv(data.members, data.projects) }
    : { ok: true, filename: `${base}.json`, contentType: "application/json; charset=utf-8", body: json(data) };
}
