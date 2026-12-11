import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, jsonb, pgTable, timestamp, unique } from "drizzle-orm/pg-core";
import { idColumn, publicId, softDelete, timestamps, tsvector } from "../columns";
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
    // Full-text document of the body text, kept by a trigger.
    searchVector: tsvector(),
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
    // Target for notifications, so a notification's comment is always on the notification's task.
    unique("comments_id_task_unique").on(t.id, t.taskId),
    check("comments_body_object", sql`jsonb_typeof(${t.body}) = 'object'`),
    // The app allows 20,000 characters of JSON; Postgres prints jsonb with extra spaces.
    check("comments_body_size", sql`char_length(${t.body}::text) <= 30000`),
    index("comments_search_vector_idx").using("gin", t.searchVector),
    index("comments_author_idx").on(t.authorMemberId),
    index("comments_task_idx").on(t.workspaceId, t.taskId, t.createdAt),
  ],
);
