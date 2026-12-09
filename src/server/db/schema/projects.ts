import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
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
import { archivable, idColumn, publicId, softDelete, timestamps } from "../columns";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/** Project keys are 2 to 10 characters: capital letters and digits, starting with a letter (WEB, APP2). */
const KEY_PATTERN = sql.raw("'^[A-Z][A-Z0-9]{1,9}$'");

export const projects = pgTable(
  "projects",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    name: text().notNull(),
    key: text().notNull(),
    description: text(),
    // is_private and project_members exist now (cheap) but have no UI until v2.
    isPrivate: boolean().notNull().default(false),
    // Per-project task counter; incremented in the same transaction as the task insert.
    nextTaskNumber: integer().notNull().default(1),
    createdByMemberId: bigint({ mode: "number" }).notNull(),
    ...timestamps,
    ...archivable,
    ...softDelete,
  },
  (t) => [
    unique("projects_workspace_key_unique").on(t.workspaceId, t.key),
    // Target for composite foreign keys that must stay inside one Workspace.
    unique("projects_id_workspace_unique").on(t.id, t.workspaceId),
    foreignKey({
      name: "projects_created_by_fk",
      columns: [t.createdByMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    check("projects_key_format", sql`${t.key} ~ ${KEY_PATTERN}`),
    check("projects_name_length", sql`char_length(btrim(${t.name})) between 1 and 80`),
    // Trigram index: the command palette searches names with ILIKE '%text%'.
    index("projects_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
    check("projects_next_task_number_positive", sql`${t.nextTaskNumber} >= 1`),
  ],
);

/** Old project keys. They keep resolving and stay reserved for the Workspace. */
export const projectKeyAliases = pgTable(
  "project_key_aliases",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    key: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("project_key_aliases_workspace_key_unique").on(t.workspaceId, t.key),
    foreignKey({
      name: "project_key_aliases_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    index("project_key_aliases_project_idx").on(t.projectId),
    check("project_key_aliases_key_format", sql`${t.key} ~ ${KEY_PATTERN}`),
  ],
);

/** Who can access a private project, and Guest access. */
export const projectMembers = pgTable(
  "project_members",
  {
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    workspaceMemberId: bigint({ mode: "number" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "project_members_pk", columns: [t.projectId, t.workspaceMemberId] }),
    foreignKey({
      name: "project_members_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    foreignKey({
      name: "project_members_member_fk",
      columns: [t.workspaceMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    index("project_members_member_idx").on(t.workspaceId, t.workspaceMemberId),
  ],
);

/** Per-user project state: favorites, recents and remembered view settings. */
export const projectUserState = pgTable(
  "project_user_state",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    workspaceMemberId: bigint({ mode: "number" }).notNull(),
    projectId: bigint({ mode: "number" }).notNull(),
    isFavorite: boolean().notNull().default(false),
    lastVisitedAt: timestamp({ withTimezone: true }),
    // { view, grouping, filters }
    viewPrefs: jsonb().notNull().default({}),
    ...timestamps,
  },
  (t) => [
    unique("project_user_state_member_project_unique").on(t.workspaceMemberId, t.projectId),
    foreignKey({
      name: "project_user_state_member_fk",
      columns: [t.workspaceMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    foreignKey({
      name: "project_user_state_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    index("project_user_state_recent_idx").on(t.workspaceId, t.workspaceMemberId, t.lastVisitedAt),
  ],
);
