import { sql } from "drizzle-orm";
import { bigint, boolean, check, doublePrecision, foreignKey, index, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";
import { statusCategoryEnum } from "./enums";
import { projects } from "./projects";
import { workspaceIdColumn } from "./workspaces";

/** A project's named statuses, each in one of four fixed categories. */
export const statuses = pgTable(
  "statuses",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    name: text().notNull(),
    category: statusCategoryEnum().notNull(),
    position: doublePrecision().notNull(),
    isDefault: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "statuses_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    // Target for tasks, so a task's status is always in the task's own project.
    unique("statuses_id_project_unique").on(t.id, t.projectId),
    // New tasks start in the project's one default status.
    uniqueIndex("statuses_one_default").on(t.projectId).where(sql`${t.isDefault}`),
    // Two statuses of a project cannot share a name, whatever the capitals.
    uniqueIndex("statuses_project_name_lower_unique").on(t.projectId, sql`lower(${t.name})`),
    check("statuses_position_finite", sql`${t.position} < 'Infinity' and ${t.position} > '-Infinity'`),
    check("statuses_name_length", sql`char_length(btrim(${t.name})) between 1 and 40`),
    index("statuses_project_idx").on(t.workspaceId, t.projectId, t.position),
  ],
);
