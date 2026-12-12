import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * A saved starting point for new projects: a snapshot of a project's statuses, sections and open tasks
 * (see `src/lib/project-template.ts` for its shape). Workspace-wide; Owners and Admins create, edit and delete them,
 * everyone but Guests can start a project from one. The snapshot is validated when written and when read.
 */
export const projectTemplates = pgTable(
  "project_templates",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    name: text().notNull(),
    /** One line on what the template is for, shown on its card. */
    description: text().notNull().default(""),
    data: jsonb().notNull(),
    createdByMemberId: bigint({ mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "project_templates_member_fk",
      columns: [t.createdByMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    uniqueIndex("project_templates_name_lower_unique").on(t.workspaceId, sql`lower(${t.name})`),
    check("project_templates_name_length", sql`char_length(btrim(${t.name})) between 1 and 80`),
    check("project_templates_description_length", sql`char_length(${t.description}) <= 300`),
    check("project_templates_data_size", sql`char_length(${t.data}::text) <= 1000000`),
    index("project_templates_workspace_idx").on(t.workspaceId),
  ],
);
