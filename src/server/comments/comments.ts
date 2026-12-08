import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { comments, tasks, users, workspaceMembers } from "@/server/db/schema";
import { recordTaskActivity } from "@/server/activity/log";
import { notifyMentions } from "@/server/notifications/notifications";
import { queueNotificationEmails } from "@/server/notifications/email";
import { keepOnlyMentionsOf, mentionedIds, type RichText } from "@/lib/rich-text";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** Mentions are kept only for people who are in this Workspace. */
async function cleanBody(ws: WorkspaceContext, body: RichText): Promise<RichText> {
  const ids = mentionedIds(body);
  if (ids.length === 0) return body;
  const found = await db
    .select({ uuid: workspaceMembers.uuid })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, ws.id), inArray(workspaceMembers.uuid, ids), isNull(workspaceMembers.removedAt)));
  return keepOnlyMentionsOf(body, new Set(found.map((m) => m.uuid)));
}

/** Adds a comment to a live task of the project. Returns false when the task is not there. */
export async function addComment(ws: WorkspaceContext, projectId: number, taskUuid: string, body: RichText) {
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.uuid, taskUuid), eq(tasks.workspaceId, ws.id), eq(tasks.projectId, projectId), isNull(tasks.deletedAt)));
  if (!task) return false;
  const clean = await cleanBody(ws, body);
  await db.transaction(async (tx) => {
    const [comment] = await tx
      .insert(comments)
      .values({ workspaceId: ws.id, taskId: task.id, authorMemberId: ws.memberId, body: clean })
      .returning({ id: comments.id });
    await notifyMentions(tx, ws, { projectId, taskId: task.id, commentId: comment.id }, clean);
  });
  await queueNotificationEmails(ws.id);
  return true;
}

/** Changes the text of the member's own comment. Returns false when it is not theirs or is gone. */
export async function editComment(ws: WorkspaceContext, projectId: number, commentUuid: string, body: RichText) {
  const [comment] = await findComment(ws, projectId, commentUuid);
  if (!comment || comment.authorMemberId !== ws.memberId) return false;
  const clean = await cleanBody(ws, body);
  await db.transaction(async (tx) => {
    await tx.update(comments).set({ body: clean, editedAt: new Date() }).where(eq(comments.id, comment.id));
    // Only people mentioned for the first time hear about it (one notice per person per comment).
    await notifyMentions(tx, ws, { projectId, taskId: comment.taskId, commentId: comment.id }, clean);
  });
  await queueNotificationEmails(ws.id);
  return true;
}

/**
 * Soft-deletes a comment: its author may, and so may an Owner or Admin (docs/permissions.md).
 * Returns false when the comment is gone or the member may not delete it.
 */
export async function deleteComment(ws: WorkspaceContext, projectId: number, commentUuid: string) {
  const [comment] = await findComment(ws, projectId, commentUuid);
  if (!comment) return false;
  const moderator = ws.role === "owner" || ws.role === "admin";
  if (comment.authorMemberId !== ws.memberId && !moderator) return false;
  const [author] = await db
    .select({ name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.id, comment.authorMemberId));
  await db.transaction(async (tx) => {
    await tx.update(comments).set({ deletedAt: new Date() }).where(eq(comments.id, comment.id));
    await recordTaskActivity(tx, ws, comment.taskId, "task.comment_deleted", { author: comment.authorMemberId === ws.memberId ? undefined : author?.name });
  });
  return true;
}

function findComment(ws: WorkspaceContext, projectId: number, commentUuid: string) {
  return db
    .select({ id: comments.id, taskId: comments.taskId, authorMemberId: comments.authorMemberId })
    .from(comments)
    .innerJoin(tasks, and(eq(tasks.id, comments.taskId), eq(tasks.workspaceId, comments.workspaceId)))
    .where(
      and(
        eq(comments.uuid, commentUuid),
        eq(comments.workspaceId, ws.id),
        eq(tasks.projectId, projectId),
        isNull(tasks.deletedAt),
        isNull(comments.deletedAt),
      ),
    );
}
