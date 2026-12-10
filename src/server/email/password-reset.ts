import "server-only";
import { appUrl } from "@/server/app-url";
import { sendAccountEmail } from "./mailer";
import { passwordResetEmail } from "./templates";

/** How long a reset link works, in seconds. Also given to Better Auth, which stores and expires the token. */
export const RESET_VALID_SECONDS = 60 * 60;

/**
 * Emails a password reset link through the installation's own SMTP server (never a Workspace's: its
 * admins could read the link). Without one, nothing is sent (the page answers the same either way, so it
 * cannot be used to find out who has an account). Failures are logged, never shown.
 */
export async function sendPasswordResetEmail(user: { id: number; name: string; email: string }, token: string) {
  const url = `${await appUrl()}/reset-password/${encodeURIComponent(token)}`;
  const result = await sendAccountEmail(user.email, passwordResetEmail({ name: user.name, url, validMinutes: RESET_VALID_SECONDS / 60 }));
  if (!result.ok) console.warn("[email] password reset email not sent:", result.error);
}
