import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { archivable, idColumn, publicId, softDelete, timestamps, tsvector } from "../columns";
import { taskPriorityEnum } from "./enums";
import { projects } from "./projects";
import { phases } from "./phases";
import { sections } from "./sections";
import { statuses } from "./statuses";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * Every task, including subtasks (a task with a parent). Subtasks are one level only:
 * the composite foreign keys keep a subtask in its parent's project, and the
 * `tasks_subtask_depth` trigger (see the migrations) rejects a parent that is itself a subtask.
 * The human key shown to users is `<project key>-<number>`; the public id is `uuid`.
 */
export const tasks = pgTable(
  "tasks",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    number: integer().notNull(),
    parentTaskId: bigint({ mode: "number" }),
    sectionId: bigint({ mode: "number" }),
    phaseId: bigint({ mode: "number" }),
    statusId: bigint({ mode: "number" }).notNull(),
    title: text().notNull(),
    // Rich-text document (Tiptap JSON).
    description: jsonb(),
    // Goes up by one on every description save; a save must name the version it started from, so two people
    // editing at once cannot silently overwrite each other.
    descriptionVersion: integer().notNull().default(0),
    priority: taskPriorityEnum().notNull().default("none"),
    dueAt: timestamp({ withTimezone: true }),
    // False means a date-only due date (the time part of dueAt is not meaningful).
    dueHasTime: boolean().notNull().default(false),
    // How the task repeats (see src/lib/recurrence.ts), or null. Completing a repeating task moves its due date on instead of closing it.
    recurrence: jsonb(),
    // Full-text document of the title (weight A) and the description text (B), kept by a trigger. Searched by src/server/search/full-search.ts.
    searchVector: tsvector(),
    // Fractional position for manual ordering within a section or list.
    position: doublePrecision().notNull(),
    createdByMemberId: bigint({ mode: "number" }).notNull(),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
    ...archivable,
    ...softDelete,
  },
  (t) => [
    unique("tasks_project_number_unique").on(t.projectId, t.number),
    unique("tasks_id_workspace_unique").on(t.id, t.workspaceId),
    unique("tasks_id_project_unique").on(t.id, t.projectId),
    foreignKey({
      name: "tasks_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    foreignKey({
      name: "tasks_parent_fk",
      columns: [t.parentTaskId, t.projectId],
      foreignColumns: [t.id, t.projectId],
    }),
    foreignKey({
      name: "tasks_section_fk",
      columns: [t.sectionId, t.projectId],
      foreignColumns: [sections.id, sections.projectId],
    }),
    foreignKey({
      name: "tasks_phase_fk",
      columns: [t.phaseId, t.projectId],
      foreignColumns: [phases.id, phases.projectId],
    }),
    foreignKey({
      name: "tasks_status_fk",
      columns: [t.statusId, t.projectId],
      foreignColumns: [statuses.id, statuses.projectId],
    }),
    foreignKey({
      name: "tasks_created_by_fk",
      columns: [t.createdByMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    // Subtasks have no section (it belongs to the top-level task's place in the list).
    check("tasks_subtask_no_section", sql`${t.parentTaskId} is null or ${t.sectionId} is null`),
    // Subtasks have no phase either: they count with their parent.
    check("tasks_subtask_no_phase", sql`${t.parentTaskId} is null or ${t.phaseId} is null`),
    // A date-only due date is stored as UTC midnight (see the task model).
    check("tasks_date_only_due_at_midnight", sql`${t.dueHasTime} or ${t.dueAt} is null or (${t.dueAt} at time zone 'UTC')::time = '00:00'`),
    // NaN and infinity would break ordering; the comparison is false for both.
    check("tasks_position_finite", sql`${t.position} < 'Infinity' and ${t.position} > '-Infinity'`),
    check("tasks_recurrence_object", sql`${t.recurrence} is null or (jsonb_typeof(${t.recurrence}) = 'object' and ${t.dueAt} is not null)`),
    check("tasks_description_object", sql`${t.description} is null or jsonb_typeof(${t.description}) = 'object'`),
    // The app allows 200,000 characters of JSON; Postgres prints jsonb with extra spaces, hence the room.
    check("tasks_description_size", sql`${t.description} is null or char_length(${t.description}::text) <= 300000`),
    check("tasks_title_length", sql`char_length(btrim(${t.title})) between 1 and 500`),
    // Trigram index: the command palette searches titles with ILIKE '%text%'.
    index("tasks_search_vector_idx").using("gin", t.searchVector),
    index("tasks_title_trgm_idx").using("gin", sql`${t.title} gin_trgm_ops`),
    check("tasks_number_positive", sql`${t.number} >= 1`),
    check("tasks_not_own_parent", sql`${t.parentTaskId} is null or ${t.parentTaskId} <> ${t.id}`),
    check("tasks_due_time_needs_date", sql`not ${t.dueHasTime} or ${t.dueAt} is not null`),
    index("tasks_project_status_idx").on(t.workspaceId, t.projectId, t.statusId),
    index("tasks_parent_idx").on(t.parentTaskId),
    index("tasks_section_idx").on(t.sectionId),
    index("tasks_phase_idx").on(t.phaseId),
    // Foreign-key lookups when a status is deleted or members are erased.
    index("tasks_status_idx").on(t.statusId),
    index("tasks_created_by_idx").on(t.createdByMemberId),
  ],
);

/** Old `KEY-N` references of tasks that moved to another project; they keep redirecting to the task. */
export const taskKeyAliases = pgTable(
  "task_key_aliases",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    key: text().notNull(),
    number: integer().notNull(),
    taskId: bigint({ mode: "number" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("task_key_aliases_workspace_key_number_unique").on(t.workspaceId, t.key, t.number),
    check("task_key_aliases_key_format", sql`${t.key} ~ '^[A-Z][A-Z0-9]{1,9}$'`),
    check("task_key_aliases_number_positive", sql`${t.number} >= 1`),
    foreignKey({
      name: "task_key_aliases_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    index("task_key_aliases_task_idx").on(t.taskId),
  ],
);

/**
 * The people a task is assigned to: any number of members of the task's Workspace, all equal (no "main" assignee).
 * The composite foreign keys keep both sides in the task's Workspace. At most 20 per task (an app rule).
 */
export const taskAssignees = pgTable(
  "task_assignees",
  {
    workspaceId: workspaceIdColumn(),
    taskId: bigint({ mode: "number" }).notNull(),
    memberId: bigint({ mode: "number" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "task_assignees_pk", columns: [t.taskId, t.memberId] }),
    foreignKey({
      name: "task_assignees_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    foreignKey({
      name: "task_assignees_member_fk",
      columns: [t.memberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    // A member's tasks (My Tasks, the sidebar count) and the foreign-key lookups when members are erased.
    index("task_assignees_member_idx").on(t.workspaceId, t.memberId),
  ],
);
