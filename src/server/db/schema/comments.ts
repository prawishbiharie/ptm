import { bigint, foreignKey, index, jsonb, pgTable, timestamp } from "drizzle-orm/pg-core";
import { idColumn, publicId, softDelete, timestamps } from "../columns";
import { tasks } from "./tasks";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * A comment on a task (or subtask). The body is a rich-text document (Tiptap JSON); @mentions are
 * `mention` nodes inside it that carry the mentioned member's public id.
 */
export const comments = pgTable(
  "comments",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    taskId: bigint({ mode: "number" }).notNull(),
    authorMemberId: bigint({ mode: "number" }).notNull(),
    body: jsonb().notNull(),
    editedAt: timestamp({ withTimezone: true }),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    foreignKey({
      name: "comments_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    foreignKey({
      name: "comments_author_fk",
      columns: [t.authorMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    index("comments_task_idx").on(t.workspaceId, t.taskId, t.createdAt),
  ],
);
