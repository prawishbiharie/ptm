import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { workspaceEmailSettings, workspaceMembers, workspaces } from "@/server/db/schema";

/**
 * The Workspace whose SMTP server sends email that has no "current Workspace" (a password reset, a
 * verification link): the earliest-joined Workspace of the user that has email switched on. Null when
 * none of their Workspaces can send email.
 */
export async function findEmailSenderWorkspace(userId: number): Promise<number | null> {
  const [sender] = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .innerJoin(workspaceEmailSettings, and(eq(workspaceEmailSettings.workspaceId, workspaceMembers.workspaceId), eq(workspaceEmailSettings.enabled, true)))
    .where(and(eq(workspaceMembers.userId, userId), isNull(workspaceMembers.removedAt)))
    .orderBy(asc(workspaceMembers.joinedAt))
    .limit(1);
  return sender?.workspaceId ?? null;
}
