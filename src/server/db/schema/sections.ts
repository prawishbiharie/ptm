import { sql } from "drizzle-orm";
import { bigint, check, doublePrecision, foreignKey, index, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";
import { projects } from "./projects";
import { workspaceIdColumn } from "./workspaces";

export const sections = pgTable(
  "sections",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    name: text().notNull(),
    position: doublePrecision().notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "sections_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    // Target for tasks, so a task's section is always in the task's own project.
    unique("sections_id_project_unique").on(t.id, t.projectId),
    // Section names are unique per project, ignoring case.
    uniqueIndex("sections_project_name_lower_unique").on(t.projectId, sql`lower(${t.name})`),
    check("sections_position_finite", sql`${t.position} < 'Infinity' and ${t.position} > '-Infinity'`),
    check("sections_name_length", sql`char_length(btrim(${t.name})) between 1 and 80`),
    index("sections_project_idx").on(t.workspaceId, t.projectId, t.position),
  ],
);
