import { bigint, foreignKey, index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { idColumn } from "../columns";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * Append-only history of what people changed. App code only inserts: rows are never updated or
 * deleted. `entity_id` is the internal id of the thing the action was about (a task for now), so it
 * has no foreign key: the log must outlive what it describes. `changes` holds the values as they
 * were shown at the time (status names, people's names), so the history reads the same later.
 */
export const activityLog = pgTable(
  "activity_log",
  {
    ...idColumn,
    workspaceId: workspaceIdColumn(),
    entityType: text().notNull(),
    entityId: bigint({ mode: "number" }).notNull(),
    actorMemberId: bigint({ mode: "number" }).notNull(),
    action: text().notNull(),
    changes: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "activity_log_actor_fk",
      columns: [t.actorMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    // The Workspace-wide feed: newest first for one Workspace.
    index("activity_log_workspace_time_idx").on(t.workspaceId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()),
    index("activity_log_entity_idx").on(t.workspaceId, t.entityType, t.entityId, t.createdAt),
  ],
);
