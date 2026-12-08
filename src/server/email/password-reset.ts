import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { workspaceEmailSettings, workspaceMembers, workspaces } from "@/server/db/schema";
import { appUrl } from "@/server/app-url";
import { sendWorkspaceEmail } from "./mailer";
import { passwordResetEmail } from "./templates";

/** How long a reset link works, in seconds. Also given to Better Auth, which stores and expires the token. */
export const RESET_VALID_SECONDS = 60 * 60;

/**
 * Emails a password reset link. A reset is asked for before anyone is signed in, so there is no
 * "current Workspace": the email goes out through the earliest-joined Workspace of the user that has
 * email switched on. A person whose Workspaces have no email set up gets nothing (and the page does not
 * say, so it cannot be used to find out who has an account). Failures are logged, never shown.
 */
export async function sendPasswordResetEmail(user: { id: number; name: string; email: string }, token: string) {
  const [sender] = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .innerJoin(workspaceEmailSettings, and(eq(workspaceEmailSettings.workspaceId, workspaceMembers.workspaceId), eq(workspaceEmailSettings.enabled, true)))
    .where(and(eq(workspaceMembers.userId, user.id), isNull(workspaceMembers.removedAt)))
    .orderBy(asc(workspaceMembers.joinedAt))
    .limit(1);
  if (!sender) {
    console.warn("[email] password reset asked for a user whose Workspaces have no email set up");
    return;
  }
  const url = `${await appUrl()}/reset-password/${encodeURIComponent(token)}`;
  const result = await sendWorkspaceEmail(sender.workspaceId, user.email, passwordResetEmail({ name: user.name, url, validMinutes: RESET_VALID_SECONDS / 60 }));
  if (!result.ok) console.warn("[email] password reset email failed:", result.error);
}
