import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { APIError } from "better-auth/api";
import { and, eq, lt, max } from "drizzle-orm";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { sessions, twoFactorUsedCodes } from "@/server/db/schema";
import { sendAccountEmail } from "@/server/email/mailer";
import { securityNoticeEmail } from "@/server/email/templates";

type Person = { id: number; name: string; email: string };

/**
 * Marks an authenticator code as used for this person. False when it was already used: a code is valid for about 90 seconds,
 * so one that was watched or intercepted must not work a second time. Old rows are deleted here as well as by the daily purge.
 */
export async function claimCode(userId: number, code: string): Promise<boolean> {
  const claimed = await db.insert(twoFactorUsedCodes).values({ userId, code }).onConflictDoNothing().returning({ id: twoFactorUsedCodes.id });
  if (claimed.length === 0) return false;
  await db.delete(twoFactorUsedCodes).where(and(eq(twoFactorUsedCodes.userId, userId), lt(twoFactorUsedCodes.usedAt, new Date(Date.now() - 10 * 60 * 1000))));
  return true;
}

/**
 * For changes that need more than a session: a current code from the app, or a recovery code (which is then spent), on top of
 * the password. Someone who found a signed-in browser and knows the password still cannot turn two-factor authentication off,
 * make new recovery codes or delete the account. The caller has already checked the signed-in person and rate-limited.
 */
export async function checkSecondFactor(user: Person, raw: string): Promise<{ ok: true; usedRecoveryCode: boolean } | { ok: false; error: string }> {
  const code = String(raw ?? "").trim();
  const bad = { ok: false, error: "That code is not right. Use the newest code from your app, or one of your recovery codes." } as const;
  if (!code || code.length > 64) return { ok: false, error: "Enter a code from your authenticator app, or a recovery code." };
  const digits = code.replace(/\s/g, "");
  try {
    if (/^\d{6}$/.test(digits)) {
      await auth.api.verifyTOTP({ body: { code: digits }, headers: await headers() });
      if (!(await claimCode(user.id, digits))) return bad;
      return { ok: true, usedRecoveryCode: false };
    }
    await auth.api.verifyBackupCode({ body: { code: digits }, headers: await headers() });
    return { ok: true, usedRecoveryCode: true };
  } catch (error) {
    if (error instanceof APIError) return bad;
    return unreadable(error);
  }
}

/**
 * Something other than a wrong code went wrong: most often the stored secret cannot be decrypted, because BETTER_AUTH_SECRET
 * is not the one it was encrypted with. Logged for the operator, who can fix the secret or reset the account
 * (scripts/reset-two-factor.mjs); the person gets a plain message instead of a crash.
 */
export function unreadable(error: unknown): { ok: false; error: string } {
  console.error(JSON.stringify({ level: "error", event: "two_factor_check_failed", message: error instanceof Error ? error.message : String(error) }));
  return { ok: false, error: "The code could not be checked because of a problem on the server. Try again, and if it keeps happening tell the people who run PTM." };
}

/** Ends every session of the person except the newest one, which is the one just made (turning two-factor authentication on replaces the current session). */
export async function signOutAllButNewest(userId: number): Promise<void> {
  const [{ newest }] = await db.select({ newest: max(sessions.id) }).from(sessions).where(eq(sessions.userId, userId));
  if (newest === null) return;
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.id, newest)));
}

export type SecurityEvent = "enabled" | "disabled" | "codes_regenerated" | "recovery_code_used" | "lockout_reset";

const wording: Record<SecurityEvent, string> = {
  enabled: "two-factor authentication was turned on for your PTM account",
  disabled: "two-factor authentication was turned off for your PTM account",
  codes_regenerated: "new recovery codes were made for your PTM account (the old ones stopped working)",
  recovery_code_used: "a recovery code was used to sign in to your PTM account",
  lockout_reset: "two-factor authentication was reset for your PTM account by the people who run this server",
};

/**
 * Leaves a line in the server log (security events are what an operator looks for after an incident) and, where the
 * installation can send email, tells the person. Sent after the response, so a slow mail server never delays the page.
 */
export function securityNotice(user: Person, event: SecurityEvent): void {
  console.info(JSON.stringify({ level: "info", event: `two_factor_${event}`, userId: user.id }));
  after(async () => {
    const result = await sendAccountEmail(user.email, securityNoticeEmail({ name: user.name, what: wording[event] }));
    if (!result.ok && !result.notConfigured) console.warn("[email] security notice not sent:", result.error);
  });
}
