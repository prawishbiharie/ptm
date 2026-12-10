import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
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
    // Partitioned by month on created_at (see the migration), so the primary key has to include it.
    id: bigint({ mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    workspaceId: workspaceIdColumn(),
    entityType: text().notNull(),
    entityId: bigint({ mode: "number" }).notNull(),
    actorMemberId: bigint({ mode: "number" }).notNull(),
    action: text().notNull(),
    changes: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "activity_log_pkey", columns: [t.id, t.createdAt] }),
    foreignKey({
      name: "activity_log_actor_fk",
      columns: [t.actorMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    index("activity_log_entity_idx").on(t.workspaceId, t.entityType, t.entityId, t.createdAt),
    index("activity_log_actor_idx").on(t.actorMemberId),
    check("activity_log_entity_type_known", sql`${t.entityType} in ('task', 'project', 'workspace')`),
    check("activity_log_action_shape", sql`${t.action} ~ '^[a-z]+[.][a-z_]+$'`),
    check("activity_log_changes_size", sql`${t.changes} is null or char_length(${t.changes}::text) <= 20000`),
  ],
);
