import "server-only";
import { appUrl } from "@/server/app-url";
import { sendAccountEmail } from "./mailer";
import { changeEmailConfirmEmail, verifyEmailEmail } from "./templates";

type Person = { id: number; name: string; email: string };

const link = async (token: string) => `${await appUrl()}/verify-email?token=${encodeURIComponent(token)}`;

/** Emails a verification link to `user.email` (the current address, or the new one during a change) through the installation's SMTP server. */
export async function sendVerificationLink(user: Person, token: string) {
  const result = await sendAccountEmail(user.email, verifyEmailEmail({ name: user.name, url: await link(token) }));
  if (!result.ok) console.warn("[email] verification email not sent:", result.error);
}

/** Emails the confirmation link for an address change to the CURRENT address (`user.email`). */
export async function sendChangeConfirmationLink(user: Person, newEmail: string, token: string) {
  const result = await sendAccountEmail(user.email, changeEmailConfirmEmail({ name: user.name, newEmail, url: await link(token) }));
  if (!result.ok) console.warn("[email] change confirmation email not sent:", result.error);
}
