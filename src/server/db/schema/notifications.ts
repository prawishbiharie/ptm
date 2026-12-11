import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { idColumn, publicId } from "../columns";
import { comments } from "./comments";
import { tasks } from "./tasks";
import { workspaceIdColumn, workspaceMembers } from "./workspaces";

/**
 * Something that happened which one member should hear about. `type` is `mention` (someone @mentioned
 * the recipient in a comment on a task), `assignment` (someone assigned the recipient a task; no comment) or `reminder`
 * (the recipient's own reminder came due; the actor is the recipient themselves).
 * A row is only a pointer: what it says is read from the task and comment when it is shown, so a deleted
 * comment or task simply stops appearing. `emailed_at` is for the email digest that is not built yet.
 */
export const notifications = pgTable(
  "notifications",
  {
    ...idColumn,
    ...publicId(),
    workspaceId: workspaceIdColumn(),
    recipientMemberId: bigint({ mode: "number" }).notNull(),
    actorMemberId: bigint({ mode: "number" }).notNull(),
    type: text().notNull(),
    taskId: bigint({ mode: "number" }).notNull(),
    commentId: bigint({ mode: "number" }),
    readAt: timestamp({ withTimezone: true }),
    emailedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "notifications_recipient_fk",
      columns: [t.recipientMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    foreignKey({
      name: "notifications_actor_fk",
      columns: [t.actorMemberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
    }),
    foreignKey({
      name: "notifications_task_fk",
      columns: [t.taskId, t.workspaceId],
      foreignColumns: [tasks.id, tasks.workspaceId],
    }),
    // The comment (when there is one) belongs to the same task, and so to the same Workspace.
    foreignKey({
      name: "notifications_comment_fk",
      columns: [t.commentId, t.taskId],
      foreignColumns: [comments.id, comments.taskId],
    }),
    // One notice per person per comment, so editing a comment never notifies the same person twice.
    uniqueIndex("notifications_one_per_comment").on(t.commentId, t.recipientMemberId, t.type),
    check("notifications_type_known", sql`${t.type} in ('mention', 'assignment', 'reminder')`),
    // The unread count and the Unread tab.
    index("notifications_unread_idx").on(t.workspaceId, t.recipientMemberId).where(sql`${t.readAt} is null`),
    index("notifications_recipient_idx").on(t.workspaceId, t.recipientMemberId, t.createdAt),
    // Foreign-key lookups when tasks or members are erased (the purge job).
    index("notifications_task_idx").on(t.taskId),
    index("notifications_actor_idx").on(t.actorMemberId),
  ],
);
