import "server-only";
import { appUrl } from "@/server/app-url";
import { sendWorkspaceEmail } from "./mailer";
import { findEmailSenderWorkspace } from "./sender";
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
  const senderId = await findEmailSenderWorkspace(user.id);
  if (senderId === null) {
    console.warn("[email] password reset asked for a user whose Workspaces have no email set up");
    return;
  }
  const url = `${await appUrl()}/reset-password/${encodeURIComponent(token)}`;
  const result = await sendWorkspaceEmail(senderId, user.email, passwordResetEmail({ name: user.name, url, validMinutes: RESET_VALID_SECONDS / 60 }));
  if (!result.ok) console.warn("[email] password reset email failed:", result.error);
}
