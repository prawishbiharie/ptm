"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import QRCode from "qrcode";
import { z } from "zod";
import {
  checkPassword,
  deleteAccount,
  getTwoFactorEnabled,
  requestEmailChange,
  requestVerification,
  notificationPreferenceKeys,
  setNotificationPreference,
  type NotificationPreferenceKey,
  signOutDevice,
  signOutOtherDevices,
  updateName,
  type AccountResult,
  type EmailChangeStep,
} from "@/server/account/account";
import { auth } from "@/server/auth";
import { checkSecondFactor, claimCode, securityNotice, signOutAllButNewest } from "@/server/auth/two-factor";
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

/** Changes one notification choice (an email or inbox switch) for the signed-in person. */
export async function setNotificationPreferenceAction(key: NotificationPreferenceKey, on: boolean): Promise<AccountResult> {
  if (typeof on !== "boolean" || !notificationPreferenceKeys.includes(key)) return { ok: false, error: "That setting is not valid." };
  const result = await setNotificationPreference(await requireUser(), key, on);
  if (result.ok) revalidatePath("/account", "layout");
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
  revalidatePath("/account", "layout");
  return { ok: true };
}

/** Signs one other device out. */
export async function signOutDeviceAction(handle: string): Promise<AccountResult> {
  const parsed = z.string().regex(/^[0-9a-f]{24}$/).safeParse(handle);
  if (!parsed.success) return { ok: false, error: "That device is not valid." };
  const result = await signOutDevice(await requireUser(), parsed.data);
  revalidatePath("/account", "layout");
  return result;
}

/** Signs out everywhere except this device. */
export async function signOutOtherDevicesAction(): Promise<AccountResult> {
  const result = await signOutOtherDevices(await requireUser());
  revalidatePath("/account", "layout");
  return result;
}

/** Deletes the account (see `deleteAccount`), then sends the person to the sign-in page. */
export async function deleteAccountAction(password: string, code?: string): Promise<AccountResult> {
  const parsed = z.string().min(1, "Enter your password.").max(128).safeParse(password);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`delete-account:${user.id}`, { max: 5, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  // With two-factor authentication on, deleting the account needs a code too (password first, so a typo does not spend one).
  if (await getTwoFactorEnabled(user)) {
    if (!(await checkPassword(user.id, parsed.data))) return { ok: false, error: "That password is not right." };
    const second = await checkSecondFactor(user, code ?? "");
    if (!second.ok) return second;
  }
  const result = await deleteAccount(user, parsed.data);
  if (!result.ok) return result;
  redirect("/sign-in");
}

const passwordOnly = z.string().min(1, "Enter your password.").max(128);

/**
 * Two-factor authentication, step 1: after checking the password, makes a secret and the one-time recovery codes. Returns the
 * QR code (an SVG made here, so the secret never goes to a third party) and the secret as text for typing into an app by hand.
 * Nothing protects the account until the first code is confirmed (`confirmTwoFactorAction`); starting again replaces an unfinished setup.
 */
export async function startTwoFactorAction(password: string): Promise<AccountResult<{ qrSvg: string; secret: string; backupCodes: string[] }>> {
  const parsed = passwordOnly.safeParse(password);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`twofa-setup:${user.id}`, { max: 8, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  try {
    const made = await auth.api.enableTwoFactor({ headers: await headers(), body: { password: parsed.data } });
    if (!("totpURI" in made) || !made.totpURI || !made.backupCodes) return { ok: false, error: "Could not start the setup. Try again." };
    const secret = new URL(made.totpURI).searchParams.get("secret") ?? "";
    const qrSvg = await QRCode.toString(made.totpURI, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return { ok: true, qrSvg, secret, backupCodes: made.backupCodes };
  } catch (error) {
    if (error instanceof APIError) {
      const code = (error.body as { code?: string } | undefined)?.code ?? "";
      if (/ALREADY_ENABLED/i.test(code)) return { ok: false, error: "Two-factor authentication is already on." };
      return { ok: false, error: "Your password is not right." };
    }
    throw error;
  }
}

/** Step 2: the first code from the app proves it was set up properly, and turns two-factor authentication on. */
export async function confirmTwoFactorAction(code: string): Promise<AccountResult> {
  const parsed = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your app.").safeParse(String(code ?? "").replace(/\s/g, ""));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`twofa-confirm:${user.id}`, { max: 15, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  try {
    await auth.api.verifyTOTP({ headers: await headers(), body: { code: parsed.data } });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "That code is not right. Check the time on your phone and try the newest code." };
    throw error;
  }
  // From now on a stolen session is not enough, so end every other one: whoever had one before now needs the code too.
  await claimCode(user.id, parsed.data);
  await signOutAllButNewest(user.id);
  securityNotice(user, "enabled");
  revalidatePath("/account", "layout");
  return { ok: true };
}

/** Turns two-factor authentication off. Needs the password and a current code (or a recovery code); the secret and recovery codes are deleted. */
export async function disableTwoFactorAction(password: string, code: string): Promise<AccountResult> {
  const parsed = passwordOnly.safeParse(password);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`twofa-disable:${user.id}`, { max: 8, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  // The password first: a wrong one must not spend a code (an app code can be used once, and the next comes in up to 30 seconds).
  if (!(await checkPassword(user.id, parsed.data))) return { ok: false, error: "Your password is not right." };
  const second = await checkSecondFactor(user, code);
  if (!second.ok) return second;
  try {
    await auth.api.disableTwoFactor({ headers: await headers(), body: { password: parsed.data } });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "Could not turn it off. Try again." };
    throw error;
  }
  securityNotice(user, "disabled");
  revalidatePath("/account", "layout");
  return { ok: true };
}

/** Makes a new set of recovery codes (the old ones stop working). Needs the password and a current code (or a recovery code). */
export async function regenerateBackupCodesAction(password: string, code: string): Promise<AccountResult<{ backupCodes: string[] }>> {
  const parsed = passwordOnly.safeParse(password);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  if (!rateLimit(`twofa-codes:${user.id}`, { max: 8, windowMs: 15 * 60 * 1000 })) return TOO_MANY;
  if (!(await checkPassword(user.id, parsed.data))) return { ok: false, error: "Your password is not right." };
  const second = await checkSecondFactor(user, code);
  if (!second.ok) return second;
  try {
    const made = await auth.api.generateBackupCodes({ headers: await headers(), body: { password: parsed.data } });
    securityNotice(user, "codes_regenerated");
    return { ok: true, backupCodes: made.backupCodes };
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "Could not make new codes. Try again." };
    throw error;
  }
}
