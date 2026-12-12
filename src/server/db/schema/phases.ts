import { sql } from "drizzle-orm";
import { bigint, check, date, doublePrecision, foreignKey, index, pgTable, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";
import { projects } from "./projects";
import { workspaceIdColumn } from "./workspaces";

/** A stage of a project's work ("Planning", "Version 2.3.1"). A task is in at most one phase, apart from its section. */
export const phases = pgTable(
  "phases",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    projectId: bigint({ mode: "number" }).notNull(),
    name: text().notNull(),
    // Both optional: a phase may be only a name. Plain calendar days.
    startDate: date({ mode: "string" }),
    targetDate: date({ mode: "string" }),
    // Set when the phase is completed; null while it is open.
    completedAt: timestamp({ withTimezone: true }),
    position: doublePrecision().notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: "phases_project_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }),
    // Target for tasks, so a task's phase is always in the task's own project.
    unique("phases_id_project_unique").on(t.id, t.projectId),
    uniqueIndex("phases_project_name_lower_unique").on(t.projectId, sql`lower(${t.name})`),
    check("phases_position_finite", sql`${t.position} < 'Infinity' and ${t.position} > '-Infinity'`),
    check("phases_name_length", sql`char_length(btrim(${t.name})) between 1 and 80`),
    check("phases_dates_ordered", sql`${t.startDate} is null or ${t.targetDate} is null or ${t.startDate} <= ${t.targetDate}`),
    index("phases_project_idx").on(t.workspaceId, t.projectId, t.position),
  ],
);
