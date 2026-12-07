import "server-only";
import { cache } from "react";
import { and, count, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { comments, notifications, projectMembers, projects, tasks, users, workspaceMembers } from "@/server/db/schema";
import { mentionedIds, plainText, type RichText } from "@/lib/rich-text";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Executor = Pick<typeof db, "select" | "insert">;

/**
 * Tells everyone @mentioned in a comment, except its author and anyone who cannot open the
 * project (private projects, docs/permissions.md). Safe to call again after an edit: a person
 * already told about this comment is not told twice.
 */
export async function notifyMentions(
  tx: Executor,
  ws: WorkspaceContext,
  target: { projectId: number; taskId: number; commentId: number },
  body: RichText,
) {
  const uuids = mentionedIds(body);
  if (uuids.length === 0) return;
  const [project] = await tx.select({ isPrivate: projects.isPrivate }).from(projects).where(eq(projects.id, target.projectId));
  const people = await tx
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, ws.id),
        inArray(workspaceMembers.uuid, uuids),
        isNull(workspaceMembers.removedAt),
        ne(workspaceMembers.id, ws.memberId),
        project?.isPrivate
          ? or(
              inArray(workspaceMembers.role, ["owner", "admin"]),
              sql`exists (select 1 from ${projectMembers} where ${projectMembers.projectId} = ${target.projectId} and ${projectMembers.workspaceMemberId} = ${workspaceMembers.id})`,
            )
          : undefined,
      ),
    );
  if (people.length === 0) return;
  await tx
    .insert(notifications)
    .values(
      people.map((p) => ({
        workspaceId: ws.id,
        recipientMemberId: p.id,
        actorMemberId: ws.memberId,
        type: "mention",
        taskId: target.taskId,
        commentId: target.commentId,
      })),
    )
    .onConflictDoNothing();
}

/** One notification as the inbox shows it. Public ids only. */
export type NotificationItem = {
  uuid: string;
  type: "mention";
  actorName: string;
  actorUuid: string;
  projectUuid: string;
  taskUuid: string;
  taskKey: string;
  taskTitle: string;
  snippet: string;
  read: boolean;
  /** ISO time, so it can cross to the browser as is. */
  createdAt: string;
};

/**
 * What the member's inbox may show: still-live comments on live tasks in projects they can see.
 * Anything the member has lost access to, or that was deleted, quietly drops out.
 */
function inboxQuery(ws: WorkspaceContext) {
  return and(
    eq(notifications.workspaceId, ws.id),
    eq(notifications.recipientMemberId, ws.memberId),
    isNull(tasks.deletedAt),
    isNull(comments.deletedAt),
    visibleProjects(ws),
  );
}

/** The member's newest notifications (read and unread), newest first. */
export async function listNotifications(ws: WorkspaceContext, limit = 20): Promise<NotificationItem[]> {
  const rows = await db
    .select({
      uuid: notifications.uuid,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      actorUuid: workspaceMembers.uuid,
      actorName: users.name,
      projectUuid: projects.uuid,
      projectKey: projects.key,
      taskUuid: tasks.uuid,
      taskNumber: tasks.number,
      taskTitle: tasks.title,
      body: comments.body,
    })
    .from(notifications)
    .innerJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, notifications.workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(comments, eq(comments.id, notifications.commentId))
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.id, notifications.actorMemberId), eq(workspaceMembers.workspaceId, notifications.workspaceId)),
    )
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(inboxQuery(ws))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit);
  return rows.map((r) => ({
    uuid: r.uuid,
    type: "mention",
    actorName: r.actorName,
    actorUuid: r.actorUuid,
    projectUuid: r.projectUuid,
    taskUuid: r.taskUuid,
    taskKey: `${r.projectKey}-${r.taskNumber}`,
    taskTitle: r.taskTitle,
    snippet: plainText(r.body as RichText),
    read: r.readAt !== null,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** How many of the member's notifications are unread. Asked for by more than one part of a page, so it runs once per request. */
export const countUnread = cache(async (ws: WorkspaceContext): Promise<number> => {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .innerJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, notifications.workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(comments, eq(comments.id, notifications.commentId))
    .where(and(inboxQuery(ws), isNull(notifications.readAt)));
  return row?.n ?? 0;
});

/** Marks one of the member's own notifications read (or every unread one when no id is given). */
export async function markRead(ws: WorkspaceContext, notificationUuid?: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.workspaceId, ws.id),
        eq(notifications.recipientMemberId, ws.memberId),
        isNull(notifications.readAt),
        notificationUuid ? eq(notifications.uuid, notificationUuid) : undefined,
      ),
    );
}
