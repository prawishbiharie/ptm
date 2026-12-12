import { roleLabel, workspaceRoles, type WorkspaceRole } from "./roles";
import { priorityLabel, type Priority } from "./task-fields";

/** What happened to a task. The values are what the history stores in `activity_log.action`. */
export type ActivityAction =
  | "task.created"
  | "task.moved"
  | "task.title_changed"
  | "task.status_changed"
  | "task.assignee_changed"
  | "task.due_changed"
  | "task.priority_changed"
  | "task.section_changed"
  | "task.phase_changed"
  | "task.label_added"
  | "task.label_removed"
  | "task.description_changed"
  | "task.subtask_added"
  | "task.comment_deleted"
  | "task.deleted"
  | "task.restored"
  | "task.recurred"
  | "task.repeat_changed";

/** The stored details of one entry: before and after for a change, or a few labels for the rest. */
export type ActivityChanges = { from?: string | null; to?: string | null; title?: string; key?: string; author?: string; fromProject?: string; toProject?: string };

const quote = (text: string | undefined) => `“${text ?? ""}”`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A calendar date ("YYYY-MM-DD") as "Dec 12, 2026". */
function day(date: string) {
  const [year, month, dayOfMonth] = date.split("-").map(Number);
  return `${MONTHS[month - 1]} ${dayOfMonth}, ${year}`;
}

/** The sentence after the person's name: "changed status from To do to Done". */
export function describeActivity(action: string, changes: ActivityChanges | null): string {
  const c = changes ?? {};
  switch (action) {
    case "task.created":
      return "created this task";
    case "task.title_changed":
      return `renamed this from ${quote(c.from ?? "")} to ${quote(c.to ?? "")}`;
    case "task.status_changed":
      return `changed status from ${c.from} to ${c.to}`;
    case "task.assignee_changed":
      if (!c.from && c.to) return `assigned this to ${c.to}`;
      if (c.from && !c.to) return `unassigned ${c.from}`;
      return `changed assignee from ${c.from} to ${c.to}`;
    case "task.due_changed":
      if (!c.to) return "removed the due date";
      if (!c.from) return `set the due date to ${day(c.to)}`;
      return `changed the due date from ${day(c.from)} to ${day(c.to)}`;
    case "task.priority_changed":
      return `changed priority from ${priorityLabel[(c.from ?? "none") as Priority]} to ${priorityLabel[(c.to ?? "none") as Priority]}`;
    case "task.section_changed":
      if (!c.from && c.to) return `moved this to the section ${quote(c.to)}`;
      if (c.from && !c.to) return `removed this from the section ${quote(c.from)}`;
      return `moved this from the section ${quote(c.from ?? undefined)} to ${quote(c.to ?? undefined)}`;
    case "task.phase_changed":
      if (!c.from && c.to) return `moved this to the phase ${quote(c.to)}`;
      if (c.from && !c.to) return `removed this from the phase ${quote(c.from)}`;
      return `moved this from the phase ${quote(c.from ?? undefined)} to ${quote(c.to ?? undefined)}`;
    case "task.label_added":
      return `added the label ${quote(c.to ?? undefined)}`;
    case "task.label_removed":
      return `removed the label ${quote(c.from ?? undefined)}`;
    case "task.description_changed":
      return "edited the description";
    case "task.subtask_added":
      return `added subtask ${c.key} ${quote(c.title)}`;
    case "task.comment_deleted":
      return c.author ? `deleted a comment by ${c.author}` : "deleted a comment";
    case "task.deleted":
      return "deleted this task";
    case "task.recurred":
      return `completed this and moved the due date to ${day(c.to ?? "")}`;
    case "task.repeat_changed":
      return c.to ? `set this to repeat: ${c.to.toLowerCase()}` : "stopped this from repeating";
    case "task.moved":
      return `moved this from ${c.fromProject ?? "another project"} (${c.from ?? ""}) to ${c.toProject ?? "another project"} (${c.to ?? ""})`;
    case "task.restored":
      return "restored this task from the Trash";
    default:
      return "made a change";
  }
}

const roleName = (role: unknown) => (workspaceRoles.includes(role as WorkspaceRole) ? roleLabel[role as WorkspaceRole] : "a new role");
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The sentence after the person's name for a Workspace history entry: "invited maya@x.com as Member". */
export function describeWorkspaceActivity(action: string, changes: Record<string, unknown> | null): string {
  const c = changes ?? {};
  switch (action) {
    case "workspace.renamed":
      return `renamed the Workspace from ${quote(text(c.from))} to ${quote(text(c.to))}`;
    case "workspace.email_settings_changed":
      return c.enabled === false ? "turned off sending email" : `updated the email (SMTP) settings${text(c.host) ? ` for ${text(c.host)}` : ""}`;
    case "workspace.imported": {
      const n = typeof c.projects === "number" ? c.projects : 0;
      return `imported ${n} project${n === 1 ? "" : "s"} from an export file${typeof c.tasks === "number" ? ` (${c.tasks} tasks)` : ""}`;
    }
    case "workspace.exported":
      return `exported the Workspace data${text(c.format) ? ` (${text(c.format).toUpperCase()})` : ""}`;
    case "trash.item_deleted":
      return `deleted the ${text(c.kind) === "project" ? "project" : "task"} ${quote(text(c.name))} for good`;
    case "trash.emptied": {
      const tasksCount = typeof c.tasks === "number" ? c.tasks : 0;
      const projectsCount = typeof c.projects === "number" ? c.projects : 0;
      const parts = [projectsCount > 0 && `${projectsCount} ${projectsCount === 1 ? "project" : "projects"}`, `${tasksCount} ${tasksCount === 1 ? "task" : "tasks"}`].filter(Boolean);
      return `emptied the Trash (${parts.join(" and ")} deleted for good)`;
    }
    case "workspace.deleted":
      return "deleted the Workspace";
    case "workspace.restored":
      return "restored the Workspace";
    case "workspace.ownership_transferred":
      return `made ${text(c.to)} the Owner`;
    case "member.invited":
      return `invited ${text(c.email)} as ${roleName(c.role)}`;
    case "invitation.revoked":
      return `withdrew the invitation for ${text(c.email)}`;
    case "member.joined":
      return `joined as ${roleName(c.role)}`;
    case "member.role_changed":
      return `changed ${text(c.member)} from ${roleName(c.from)} to ${roleName(c.to)}`;
    case "member.removed":
      return `removed ${text(c.member)} from the Workspace`;
    case "member.left":
      return "left the Workspace";
    case "project.created":
      return `created the project ${quote(text(c.project))}`;
    case "project.imported":
      return `imported the project ${quote(text(c.project))} from an export file`;
    case "project.duplicated":
      return `duplicated the project ${quote(text(c.from))} as ${quote(text(c.project))}`;
    case "project.created_from_template":
      return `created the project ${quote(text(c.project))} from the template ${quote(text(c.template))}`;
    case "template.saved":
      return `saved the project ${quote(text(c.project))} as the template ${quote(text(c.template))}`;
    case "template.created":
      return c.from ? `created the template ${quote(text(c.template))} as a copy` : `created the template ${quote(text(c.template))}`;
    case "template.duplicated":
      return `duplicated the template ${quote(text(c.from))} as ${quote(text(c.template))}`;
    case "template.deleted":
      return `deleted the template ${quote(text(c.template))}`;
    case "project.renamed":
      return `renamed the project ${quote(text(c.from))} to ${quote(text(c.to))}`;
    case "project.description_changed":
      return `changed the description of the project ${quote(text(c.project))}`;
    case "project.key_changed":
      return `changed the key of ${quote(text(c.project))} from ${text(c.from)} to ${text(c.to)}`;
    case "project.archived":
      return `archived the project ${quote(text(c.project))}`;
    case "project.restored":
      return `restored the project ${quote(text(c.project))}`;
    case "project.deleted":
      return `deleted the project ${quote(text(c.project))}`;
    case "project.status_added":
      return `added the status ${quote(text(c.status))} to ${quote(text(c.project))}`;
    case "project.status_renamed":
      return `renamed the status ${quote(text(c.from))} to ${quote(text(c.to))} in ${quote(text(c.project))}`;
    case "project.status_default":
      return `made ${quote(text(c.status))} the default status of ${quote(text(c.project))}`;
    case "project.status_deleted": {
      const moved = typeof c.moved === "number" ? c.moved : 0;
      const tail = moved > 0 ? `, moving ${moved} ${moved === 1 ? "task" : "tasks"} to ${quote(text(c.to))}` : "";
      return `deleted the status ${quote(text(c.status))} from ${quote(text(c.project))}${tail}`;
    }
    default:
      return "made a change";
  }
}
