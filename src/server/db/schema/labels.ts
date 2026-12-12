import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, timestamps } from "../columns";
import { tasks } from "./tasks";
import { workspaceIdColumn } from "./workspaces";

/** Labels are Workspace-wide; many per task. */
export const labels = pgTable(
  "labels",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    name: text().notNull(),
    color: text().notNull(),
    ...timestamps,
  },
  (t) => [
    // Label names are unique per Workspace, ignoring case.
    uniqueIndex("labels_workspace_name_lower_unique").on(t.workspaceId, sql`lower(${t.name})`),
    unique("labels_id_workspace_unique").on(t.id, t.workspaceId),
    // One of the five theme tints, or a "#rrggbb" color (src/lib/labels.ts).
    check("labels_color_known", sql`${t.color} in ('accent', 'success', 'warning', 'danger', 'neutral') or ${t.color} ~ '^#[0-9a-f]{6}$'`),
    check("labels_name_length", sql`char_length(btrim(${t.name})) between 1 and 40`),
  ],
);

export const taskLabels = pgTable(
  "task_labels",
  {
    workspaceId: workspaceIdColumn(),
    taskId: bigint({ mode: "number" }).notNull(),
    labelId: bigint({ mode: "number" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "task_labels_pk", columns: [t.taskId, t.labelId] }),
    foreignKey({
      name: "task_labels_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    foreignKey({
      name: "task_labels_label_fk",
      columns: [t.labelId, t.workspaceId],
      foreignColumns: [labels.id, labels.workspaceId],
    }),
    index("task_labels_label_idx").on(t.workspaceId, t.labelId),
  ],
);
