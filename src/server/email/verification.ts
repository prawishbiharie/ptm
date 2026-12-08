import "server-only";
import { appUrl } from "@/server/app-url";
import { sendWorkspaceEmail } from "./mailer";
import { findEmailSenderWorkspace } from "./sender";
import { changeEmailConfirmEmail, verifyEmailEmail } from "./templates";

type Person = { id: number; name: string; email: string };

const link = async (token: string) => `${await appUrl()}/verify-email?token=${encodeURIComponent(token)}`;

/** Emails a verification link to `user.email` (the current address, or the new one during a change) through one of the person's Workspaces. */
export async function sendVerificationLink(user: Person, token: string) {
  const senderId = await findEmailSenderWorkspace(user.id);
  if (senderId === null) return console.warn("[email] verification link not sent: the user's Workspaces have no email set up");
  const result = await sendWorkspaceEmail(senderId, user.email, verifyEmailEmail({ name: user.name, url: await link(token) }));
  if (!result.ok) console.warn("[email] verification email failed:", result.error);
}

/** Emails the confirmation link for an address change to the CURRENT address (`user.email`). */
export async function sendChangeConfirmationLink(user: Person, newEmail: string, token: string) {
  const senderId = await findEmailSenderWorkspace(user.id);
  if (senderId === null) return console.warn("[email] change confirmation not sent: the user's Workspaces have no email set up");
  const result = await sendWorkspaceEmail(senderId, user.email, changeEmailConfirmEmail({ name: user.name, newEmail, url: await link(token) }));
  if (!result.ok) console.warn("[email] change confirmation email failed:", result.error);
}
