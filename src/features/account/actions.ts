"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { z } from "zod";
import {
  deleteAccount,
  requestEmailChange,
  requestVerification,
  setEmailNotifications,
  signOutDevice,
  signOutOtherDevices,
  updateName,
  type AccountResult,
  type EmailChangeStep,
} from "@/server/account/account";
import { auth } from "@/server/auth";
import { rateLimit } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";

const TOO_MANY = { ok: false, error: "Too many attempts. Try again in a few minutes." } as const;

/** Changes the signed-in person's name. It shows in the sidebar, on tasks, comments and the Members page. */
export async function updateNameAction(name: string): Promise<AccountResult<{ name: string }>> {
  const parsed = z.string().max(500).safeParse(name);
  if (!parsed.success) return { ok: false, error: "That name is not valid." };
  const result = await updateName(await requireUser(), parsed.data);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Emails a fresh verification link to the signed-in person's current address. */
export async function sendVerificationAction(): Promise<AccountResult> {
  return requestVerification(await requireUser());
}

/** Starts changing the sign-in address; it only changes once the emailed links are confirmed. */
export async function changeEmailAction(newEmail: string, password: string): Promise<AccountResult<{ step: EmailChangeStep; sentTo: string }>> {
  if (typeof newEmail !== "string" || typeof password !== "string" || password.length > 128) return { ok: false, error: "That did not look right." };
  return requestEmailChange(await requireUser(), newEmail, password);
}

/** Turns emails about mentions and assignments on or off for the signed-in person. */
export async function setEmailNotificationsAction(on: boolean): Promise<AccountResult> {
  if (typeof on !== "boolean") return { ok: false, error: "That setting is not valid." };
  const result = await setEmailNotifications(await requireUser(), on);
  if (result.ok) revalidatePath("/account");
  return result;
}

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: z.string().min(8, "Use at least 8 characters.").max(128, "Use 128 characters or fewer."),
  signOutOthers: z.boolean(),
});

/** Changes the password after checking the current one; optionally signs out every other device. */
export async function changePasswordAction(input: z.input<typeof passwordSchema>): Promise<AccountResult> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (parsed.data.currentPassword === parsed.data.newPassword) return { ok: false, error: "Choose a password you are not using already." };
  const user = await requireUser();
  if (!rateLimit(`password:${user.id}`, { max: 8, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  try {
    await auth.api.changePassword({
      headers: await headers(),
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
        // Not Better Auth's own option: it also replaces this device's session, and the page that re-renders
        // right after this action still carries the old cookie, so it would bounce to the sign-in page.
        revokeOtherSessions: false,
      },
    });
    if (parsed.data.signOutOthers) await signOutOtherDevices(user);
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "Your current password is not right." };
    throw error;
  }
  revalidatePath("/account");
  return { ok: true };
}

/** Signs one other device out. */
export async function signOutDeviceAction(handle: string): Promise<AccountResult> {
  const parsed = z.string().regex(/^[0-9a-f]{24}$/).safeParse(handle);
  if (!parsed.success) return { ok: false, error: "That device is not valid." };
  const result = await signOutDevice(await requireUser(), parsed.data);
  revalidatePath("/account");
  return result;
}

/** Signs out everywhere except this device. */
export async function signOutOtherDevicesAction(): Promise<AccountResult> {
  const result = await signOutOtherDevices(await requireUser());
  revalidatePath("/account");
  return result;
}

/** Deletes the account (see `deleteAccount`), then sends the person to the sign-in page. */
export async function deleteAccountAction(password: string): Promise<AccountResult> {
  const parsed = z.string().min(1, "Enter your password.").max(128).safeParse(password);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`delete-account:${user.id}`, { max: 5, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  const result = await deleteAccount(user, parsed.data);
  if (!result.ok) return result;
  redirect("/sign-in");
}
