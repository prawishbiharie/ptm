import { sql } from "drizzle-orm";
import { bigint, pgTable, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId, softDelete, timestamps } from "../columns";
import { workspaceRoleEnum } from "./enums";
import { users } from "./users";

export const workspaces = pgTable("workspaces", {
  ...idColumn,
  ...publicId(),
  name: text().notNull(),
  ...timestamps,
  ...softDelete,
});

/** Adds the `workspace_id` column every workspace-owned table carries. */
export const workspaceIdColumn = () =>
  bigint({ mode: "number" })
    .notNull()
    .references(() => workspaces.id);

/**
 * A user's membership in a Workspace. Role and per-Workspace profile live here, not on users.
 * Its uuid is the public id the API uses for assignees, authors and mentions.
 */
export const workspaceMembers = pgTable(
  "workspace_members",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    userId: bigint({ mode: "number" })
      .notNull()
      .references(() => users.id),
    role: workspaceRoleEnum().notNull(),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Set when the member leaves or is removed. The row stays so their past work (comments,
    // history, tasks they created) keeps pointing at them; joining again clears it.
    removedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique("workspace_members_workspace_user_unique").on(t.workspaceId, t.userId),
    // Target for composite foreign keys that must stay inside one Workspace.
    unique("workspace_members_id_workspace_unique").on(t.id, t.workspaceId),
    // A Workspace has exactly one owner.
    uniqueIndex("workspace_members_one_owner").on(t.workspaceId).where(sql`${t.role} = 'owner'`),
  ],
);
