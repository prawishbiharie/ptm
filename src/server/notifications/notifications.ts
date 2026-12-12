import "server-only";
import { cache } from "react";
import { and, count, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/server/db";
import { comments, notifications, projectMembers, projects, tasks, users, workspaceMembers } from "@/server/db/schema";
import { mentionedIds, plainText, type RichText } from "@/lib/rich-text";
import { visibleProjects } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Executor = Pick<typeof db, "select" | "insert">;

/** Limits a member query to people who can open the project: everyone for a public project, else Owners, Admins and its members (docs/permissions.md). */
function canOpenProject(projectId: number, isPrivate: boolean | undefined) {
  if (!isPrivate) return undefined;
  return or(
    inArray(workspaceMembers.role, ["owner", "admin"]),
    sql`exists (select 1 from ${projectMembers} where ${projectMembers.projectId} = ${projectId} and ${projectMembers.workspaceMemberId} = ${workspaceMembers.id})`,
  );
}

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
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(users.inAppMentions, true),
        eq(workspaceMembers.workspaceId, ws.id),
        inArray(workspaceMembers.uuid, uuids),
        isNull(workspaceMembers.removedAt),
        ne(workspaceMembers.id, ws.memberId),
        canOpenProject(target.projectId, project?.isPrivate),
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

/**
 * Tells a member a task was assigned to them, unless they assigned it to themselves, cannot open the
 * project, or already have an unread "assigned you" notice for this task (so assigning, unassigning
 * and assigning again does not pile up notices).
 */
export async function notifyAssignment(
  tx: Executor,
  ws: WorkspaceContext,
  target: { projectId: number; taskId: number; assigneeMemberId: number },
) {
  if (target.assigneeMemberId === ws.memberId) return;
  const [project] = await tx.select({ isPrivate: projects.isPrivate }).from(projects).where(eq(projects.id, target.projectId));
  const [person] = await tx
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(users.inAppAssignments, true),
        eq(workspaceMembers.workspaceId, ws.id),
        eq(workspaceMembers.id, target.assigneeMemberId),
        isNull(workspaceMembers.removedAt),
        canOpenProject(target.projectId, project?.isPrivate),
      ),
    );
  if (!person) return;
  const [unread] = await tx
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.workspaceId, ws.id),
        eq(notifications.recipientMemberId, person.id),
        eq(notifications.type, "assignment"),
        eq(notifications.taskId, target.taskId),
        isNull(notifications.readAt),
      ),
    );
  if (unread) return;
  await tx.insert(notifications).values({
    workspaceId: ws.id,
    recipientMemberId: person.id,
    actorMemberId: ws.memberId,
    type: "assignment",
    taskId: target.taskId,
  });
}

/** One notification as the inbox shows it. Public ids only. */
export type NotificationItem = {
  uuid: string;
  /** `mention`: someone @mentioned you in a comment. `assignment`: someone assigned you a task. `reminder`: your own reminder came due. */
  type: "mention" | "assignment" | "reminder";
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
 * What the member's inbox may show: live tasks in projects they can see, and for a mention a still-live
 * comment (an assignment has none). Anything the member has lost access to, or that was deleted, quietly
 * drops out. Queries using this join `comments` with a left join.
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

/** One page of the member's inbox: `nextCursor` is the last item's id when there may be more, to pass back as `after`. */
export type NotificationPage = { items: NotificationItem[]; nextCursor: string | null };

/**
 * The member's notifications, newest first, `limit` at a time. `after` is the id of the last item of the
 * previous page (an unknown id, or one that is not the member's own, simply starts from the top).
 * `unreadOnly` leaves out the read ones.
 */
export async function listNotificationsPage(
  ws: WorkspaceContext,
  options: { limit?: number; after?: string; unreadOnly?: boolean } = {},
): Promise<NotificationPage> {
  const limit = options.limit ?? 20;
  let afterClause: SQL | undefined;
  if (options.after) {
    const [anchor] = await db
      .select({ createdAt: notifications.createdAt, id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.uuid, options.after),
          eq(notifications.workspaceId, ws.id),
          eq(notifications.recipientMemberId, ws.memberId),
        ),
      );
    // Same order as the list below (newest first, ties by id), written as a row comparison.
    if (anchor) afterClause = sql`(${notifications.createdAt}, ${notifications.id}) < (${anchor.createdAt}, ${anchor.id})`;
  }
  const rows = await db
    .select({
      uuid: notifications.uuid,
      type: notifications.type,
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
    .leftJoin(comments, eq(comments.id, notifications.commentId))
    .innerJoin(
      workspaceMembers,
      and(eq(workspaceMembers.id, notifications.actorMemberId), eq(workspaceMembers.workspaceId, notifications.workspaceId)),
    )
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(inboxQuery(ws), options.unreadOnly ? isNull(notifications.readAt) : undefined, afterClause))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit).map((r) => ({
    uuid: r.uuid,
    type: r.type === "assignment" || r.type === "reminder" ? (r.type as "assignment" | "reminder") : ("mention" as const),
    actorName: r.actorName,
    actorUuid: r.actorUuid,
    projectUuid: r.projectUuid,
    taskUuid: r.taskUuid,
    taskKey: `${r.projectKey}-${r.taskNumber}`,
    taskTitle: r.taskTitle,
    snippet: r.body ? plainText(r.body as RichText) : "",
    read: r.readAt !== null,
    createdAt: r.createdAt.toISOString(),
  }));
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.uuid ?? null) : null };
}

/** The member's newest notifications (read and unread), newest first. */
export async function listNotifications(ws: WorkspaceContext, limit = 20): Promise<NotificationItem[]> {
  return (await listNotificationsPage(ws, { limit })).items;
}

/** How many of the member's notifications are unread. Asked for by more than one part of a page, so it runs once per request. */
export const countUnread = cache(async (ws: WorkspaceContext): Promise<number> => {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .innerJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, notifications.workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(comments, eq(comments.id, notifications.commentId))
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

/** Marks one of the member's own notifications unread again. */
export async function markUnread(ws: WorkspaceContext, notificationUuid: string) {
  await db
    .update(notifications)
    .set({ readAt: null })
    .where(
      and(
        eq(notifications.workspaceId, ws.id),
        eq(notifications.recipientMemberId, ws.memberId),
        eq(notifications.uuid, notificationUuid),
      ),
    );
}
