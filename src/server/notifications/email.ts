import "server-only";
import { after } from "next/server";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/server/db";
import { runInScope } from "@/server/db/scope";
import { comments, notifications, projects, tasks, users, workspaceMembers } from "@/server/db/schema";
import { plainText, type RichText } from "@/lib/rich-text";
import { appUrl } from "@/server/app-url";
import { sendEmail } from "@/server/email/mailer";
import { platformMail } from "@/server/email/platform";
import { notificationEmail } from "@/server/email/templates";

/** A notice older than this is never emailed (so switching email on does not mail the whole backlog, and a failing server is not retried forever). */
const FRESH_MS = 15 * 60 * 1000;
/** Most notices emailed in one pass. */
const BATCH = 50;
const SNIPPET_LENGTH = 300;

/**
 * Emails the Workspace's new notifications (through the installation's SMTP server) after the response has gone out. Call it after the
 * transaction that created a notice has committed. It never throws: a problem with email must not
 * fail a comment or a task change.
 */
export async function queueNotificationEmails(workspaceId: number) {
  try {
    const base = await appUrl();
    // After the response there is no request to take the scope from, so it is named here.
    after(() => runInScope({ userId: null, workspaceId }, () => sendPendingNotificationEmails(workspaceId, base)).catch((error) => console.error("[email] notification emails failed:", (error as Error).message)));
  } catch (error) {
    console.error("[email] could not queue notification emails:", (error as Error).message);
  }
}

/**
 * Sends the notices of one Workspace that have not been emailed yet. Each notice is claimed first
 * (`emailed_at` set in one update), so two passes running at once never send it twice. A notice the
 * recipient cannot be emailed about any more (they turned emails off, left, read it already, or the task, comment or
 * project is gone) is claimed and skipped; one whose send failed is released, to be tried again by the next pass while it is fresh.
 */
export async function sendPendingNotificationEmails(workspaceId: number, base: string) {
  // Without an SMTP server on the installation, leave the notices alone: they stay in the inbox and are never mailed later.
  if (!platformMail()) return;

  const candidates = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.workspaceId, workspaceId), isNull(notifications.emailedAt), gt(notifications.createdAt, new Date(Date.now() - FRESH_MS))))
    .orderBy(asc(notifications.createdAt))
    .limit(BATCH);
  if (candidates.length === 0) return;
  const claimed = await db
    .update(notifications)
    .set({ emailedAt: new Date() })
    .where(and(inArray(notifications.id, candidates.map((c) => c.id)), isNull(notifications.emailedAt)))
    .returning({ id: notifications.id });
  if (claimed.length === 0) return;

  const recipientMember = alias(workspaceMembers, "recipient_member");
  const recipient = alias(users, "recipient_user");
  const actorMember = alias(workspaceMembers, "actor_member");
  const actor = alias(users, "actor_user");
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      to: recipient.email,
      actorName: actor.name,
      projectUuid: projects.uuid,
      projectName: projects.name,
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
    .innerJoin(recipientMember, and(eq(recipientMember.id, notifications.recipientMemberId), eq(recipientMember.workspaceId, notifications.workspaceId)))
    .innerJoin(recipient, eq(recipient.id, recipientMember.userId))
    .innerJoin(actorMember, and(eq(actorMember.id, notifications.actorMemberId), eq(actorMember.workspaceId, notifications.workspaceId)))
    .innerJoin(actor, eq(actor.id, actorMember.userId))
    .where(
      and(
        inArray(notifications.id, claimed.map((c) => c.id)),
        isNull(notifications.readAt),
        isNull(recipientMember.removedAt),
        eq(recipient.emailNotifications, true),
        // The per-kind switch for this kind of notice.
        sql`case ${notifications.type} when 'assignment' then ${recipient.emailAssignments} when 'reminder' then ${recipient.emailReminders} else ${recipient.emailMentions} end`,
        isNull(tasks.deletedAt),
        isNull(comments.deletedAt),
        isNull(projects.deletedAt),
        isNull(projects.archivedAt),
      ),
    );

  for (const row of rows) {
    const result = await sendEmail(
      row.to,
      notificationEmail({
        kind: row.type === "assignment" || row.type === "reminder" ? (row.type as "assignment" | "reminder") : "mention",
        actorName: row.actorName,
        taskKey: `${row.projectKey}-${row.taskNumber}`,
        taskTitle: row.taskTitle,
        projectName: row.projectName,
        snippet: row.body ? plainText(row.body as RichText, SNIPPET_LENGTH) : "",
        url: `${base}/projects/${row.projectUuid}?task=${row.taskUuid}`,
        accountUrl: `${base}/account/notifications`,
      }),
    );
    if (!result.ok) {
      console.warn("[email] notification email failed:", result.error);
      // Release it so the next pass tries again.
      await db.update(notifications).set({ emailedAt: null }).where(eq(notifications.id, row.id));
    }
  }
}
