import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { comments, tasks, users, workspaceMembers } from "@/server/db/schema";
import type { RichText } from "@/lib/rich-text";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** One comment as the task panel shows it. Public ids only. */
export type CommentRow = {
  uuid: string;
  body: RichText;
  author: { uuid: string; name: string };
  /** ISO timestamps. */
  createdAt: string;
  editedAt: string | null;
};

/** The comments of one task of a project, oldest first. Loaded only for the open task panel. */
export async function listTaskComments(ws: WorkspaceContext, projectId: number, taskUuid: string): Promise<CommentRow[]> {
  const rows = await db
    .select({
      uuid: comments.uuid,
      body: comments.body,
      authorUuid: workspaceMembers.uuid,
      authorName: users.name,
      createdAt: comments.createdAt,
      editedAt: comments.editedAt,
    })
    .from(comments)
    .innerJoin(tasks, and(eq(tasks.id, comments.taskId), eq(tasks.workspaceId, comments.workspaceId)))
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, comments.authorMemberId), eq(workspaceMembers.workspaceId, comments.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(comments.workspaceId, ws.id),
        eq(tasks.uuid, taskUuid),
        eq(tasks.projectId, projectId),
        isNull(tasks.deletedAt),
        isNull(comments.deletedAt),
      ),
    )
    .orderBy(asc(comments.createdAt), asc(comments.id));

  return rows.map((r) => ({
    uuid: r.uuid,
    body: r.body as RichText,
    author: { uuid: r.authorUuid, name: r.authorName },
    createdAt: r.createdAt.toISOString(),
    editedAt: r.editedAt ? r.editedAt.toISOString() : null,
  }));
}
