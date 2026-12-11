"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { peekEmailToken, type EmailTokenKind } from "@/lib/email-token";
import { safeNext } from "@/lib/safe-next";
import { auth } from "@/server/auth";
import { clientIp as clientKey, rateLimit } from "@/server/auth/rate-limit";
import { checkSignUp, signUpRefusal } from "@/server/auth/signup-policy";
import { claimCode, securityNotice, unreadable } from "@/server/auth/two-factor";
import { db, systemDb } from "@/server/db";
import { sessions, users, workspaceMembers } from "@/server/db/schema";
import { eq, sql } from "drizzle-orm";
import { emailVerificationRequired } from "@/server/email/platform";
import { createWorkspace } from "@/server/workspaces/create-workspace";

export type FormState = {
  error?: string;
  /** Sign-up finished, but the address must be confirmed first: a link was sent here. */
  checkEmail?: string;
  fieldErrors?: Partial<Record<"name" | "email" | "password", string>>;
  values?: { name?: string; email?: string };
};

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address").max(254));

const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Use 80 characters or fewer"),
  email,
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use 128 characters or fewer"),
});

const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

/** Where to go once an emailed link has confirmed the address (an invitation page, say). Kept in this browser for a day. */
const AFTER_VERIFY_COOKIE = "ptm-after-verify";

async function rememberAfterVerify(next: string) {
  if (next === "/") return;
  (await cookies()).set(AFTER_VERIFY_COOKIE, next, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

/**
 * With verification on, Better Auth answers a sign-up for an address that is already registered with a
 * made-up user, so the form cannot reveal who has an account. Only a real, brand-new account (that id,
 * that address, in no Workspace yet) gets its first Workspace.
 */
async function genuineNewUserId(rawId: string, email: string): Promise<number | null> {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, id));
  if (!user || user.email.toLowerCase() !== email.toLowerCase()) return null;
  // No session yet, so no Workspace scope: the owner connection checks whether this account is already in a Workspace.
  const [membership] = await systemDb.select({ id: workspaceMembers.id }).from(workspaceMembers).where(eq(workspaceMembers.userId, id)).limit(1);
  return membership ? null : id;
}

function fieldErrors(error: z.ZodError): FormState["fieldErrors"] {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0]);
    if (!(key in result)) result[key] = issue.message;
  }
  return result;
}

export async function signUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const raw = { name: String(formData.get("name") ?? ""), email: String(formData.get("email") ?? "") };
  const parsed = signUpSchema.safeParse({ ...raw, password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };

  if (!rateLimit(`signup:${await clientKey()}`, { max: 10, windowMs: 60 * 60 * 1000 })) {
    return { error: "Too many attempts. Try again later.", values: raw };
  }

  const decision = await checkSignUp(parsed.data.email);
  if (!decision.ok) return { error: signUpRefusal(decision.reason), values: raw };

  const verify = emailVerificationRequired();
  try {
    // The request headers let Better Auth record the browser and address of the session (shown on the Account page).
    const result = await auth.api.signUpEmail({ body: parsed.data, headers: await headers() });
    const userId = verify ? await genuineNewUserId(result.user.id, parsed.data.email) : Number(result.user.id);
    if (userId !== null) await createWorkspace({ userId, name: `${parsed.data.name}'s workspace` });
  } catch (error) {
    if (error instanceof APIError) {
      const exists = /exist/i.test(error.message);
      return {
        error: exists ? "An account with this email already exists. Sign in instead." : "Could not create your account. Check your details and try again.",
        values: raw,
      };
    }
    throw error;
  }
  if (verify) {
    // No session yet: the emailed link confirms the address and signs the person in. The answer is the same
    // for an address that already has an account (which gets no email), so it reveals nothing.
    await rememberAfterVerify(safeNext(formData.get("next")));
    return { checkEmail: parsed.data.email };
  }
  redirect(safeNext(formData.get("next")));
}

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const raw = { email: String(formData.get("email") ?? "") };
  const parsed = signInSchema.safeParse({ ...raw, password: String(formData.get("password") ?? "") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: raw };

  // Three limits: one address trying one account, one address trying many accounts, and many addresses trying one account.
  const ip = await clientKey();
  const address = parsed.data.email.toLowerCase();
  if (
    !rateLimit(`signin:${ip}:${address}`, { max: 10, windowMs: 15 * 60 * 1000 }) ||
    !rateLimit(`signin-ip:${ip}`, { max: 40, windowMs: 15 * 60 * 1000 }) ||
    !rateLimit(`signin-email:${address}`, { max: 30, windowMs: 15 * 60 * 1000 })
  ) {
    return { error: "Too many attempts. Try again in a few minutes.", values: raw };
  }

  let needsSecondStep = false;
  try {
    const result = await auth.api.signInEmail({ body: parsed.data, headers: await headers() });
    needsSecondStep = "twoFactorRedirect" in result && result.twoFactorRedirect === true;
  } catch (error) {
    if (error instanceof APIError) {
      // Only said after the password was right: Better Auth has just emailed a fresh link.
      if ((error.body as { code?: string } | undefined)?.code === "EMAIL_NOT_VERIFIED") {
        await rememberAfterVerify(safeNext(formData.get("next")));
        return { checkEmail: parsed.data.email, values: raw };
      }
      return { error: "Incorrect email or password.", values: raw };
    }
    throw error;
  }
  // The password was right and two-factor authentication is on: no session exists yet, only a short-lived signed cookie
  // that lets the next page ask for the code.
  if (needsSecondStep) {
    const next = safeNext(formData.get("next"));
    redirect(next === "/" ? "/sign-in/two-factor" : `/sign-in/two-factor?next=${encodeURIComponent(next)}`);
  }
  redirect(safeNext(formData.get("next")));
}

export type TwoFactorFormState = { error?: string; expired?: boolean };

/**
 * The second step of signing in: a code from the authenticator app, or one of the recovery codes (each works once).
 * Better Auth counts wrong tries on the challenge (5, then it must start again) and locks the account for a while after
 * repeated failures; the limit here is on top of that, per address.
 */
export async function verifyTwoFactorAction(_previous: TwoFactorFormState, formData: FormData): Promise<TwoFactorFormState> {
  const useBackup = formData.get("mode") === "backup";
  // Recovery codes contain a dash ("abcde-fghij"): keep it, drop only spaces. An app code may be typed with a space or dash in the middle.
  const code = String(formData.get("code") ?? "").replace(useBackup ? /\s/g : /[\s-]/g, "");
  if (!code || code.length > 64) return { error: useBackup ? "Enter one of your recovery codes." : "Enter the 6-digit code from your app." };
  if (!rateLimit(`twofa:${await clientKey()}`, { max: 20, windowMs: 15 * 60 * 1000 })) return { error: "Too many attempts. Try again in a few minutes." };

  try {
    if (useBackup) {
      const result = await auth.api.verifyBackupCode({ body: { code }, headers: await headers() });
      securityNotice({ id: Number(result.user.id), name: result.user.name, email: result.user.email }, "recovery_code_used");
    } else {
      const result = await auth.api.verifyTOTP({ body: { code }, headers: await headers() });
      // An app code works once. A second sign-in with the same code (watched over a shoulder, or intercepted) must fail,
      // and the session that was just made for it is ended again before anything is sent to the browser.
      if (!(await claimCode(Number(result.user.id), code))) {
        await db.delete(sessions).where(eq(sessions.token, result.token));
        const jar = await cookies();
        for (const cookie of jar.getAll()) if (/session_(token|data)$/.test(cookie.name)) jar.delete(cookie.name);
        return { expired: true, error: "That code was already used. Sign in again and use the next code your app shows." };
      }
    }
  } catch (error) {
    if (error instanceof APIError) {
      const errorCode = (error.body as { code?: string } | undefined)?.code ?? "";
      if (/COOKIE|TOO_MANY|LOCKED|ATTEMPTS/i.test(errorCode)) return { expired: true, error: "That sign-in took too long or had too many wrong codes. Start again." };
      return { error: useBackup ? "That recovery code is not right, or was already used." : "That code is not right. Check the time on your phone and try the newest code." };
    }
    return { error: unreadable(error).error };
  }
  redirect(safeNext(formData.get("next")));
}

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

export type ResetFormState = { error?: string; sent?: boolean };

/**
 * Asks for a password reset link. The answer is the same whether or not the address has an account
 * (or the server can send email), so it cannot be used to find out who is registered.
 */
export async function forgotPasswordAction(_previous: ResetFormState, formData: FormData): Promise<ResetFormState> {
  const parsed = email.safeParse(String(formData.get("email") ?? ""));
  if (!parsed.success) return { error: "Enter a valid email address." };

  const ip = await clientKey();
  if (!rateLimit(`reset:${ip}`, { max: 10, windowMs: 60 * 60 * 1000 }) || !rateLimit(`reset-email:${parsed.data}`, { max: 3, windowMs: 15 * 60 * 1000 })) {
    return { error: "Too many requests. Try again in a few minutes." };
  }
  try {
    await auth.api.requestPasswordReset({ body: { email: parsed.data } });
  } catch (error) {
    console.error("[auth] password reset request failed:", (error as Error).message);
  }
  return { sent: true };
}

const resetSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(128, "Use 128 characters or fewer"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });

/** Sets a new password from an emailed link, then sends the person to sign in. */
export async function resetPasswordAction(token: string, _previous: ResetFormState, formData: FormData): Promise<ResetFormState> {
  const parsed = resetSchema.safeParse({ password: String(formData.get("password") ?? ""), confirm: String(formData.get("confirm") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!rateLimit(`reset-submit:${await clientKey()}`, { max: 20, windowMs: 60 * 60 * 1000 })) return { error: "Too many attempts. Try again later." };

  try {
    await auth.api.resetPassword({ body: { newPassword: parsed.data.password, token } });
  } catch (error) {
    if (error instanceof APIError) return { error: "This link has expired or was already used. Ask for a new one." };
    throw error;
  }
  redirect("/sign-in?reset=1");
}

export type ConfirmEmailState = { done?: EmailTokenKind; error?: string; next?: string };

/**
 * Confirms an emailed link: verifying an address, approving an address change, or finishing one.
 * Better Auth checks the signed token; this page asks for a click first so a mail scanner that
 * opens links cannot confirm anything by itself.
 */
export async function confirmEmailAction(token: string): Promise<ConfirmEmailState> {
  const info = peekEmailToken(token);
  if (!info || token.length > 2000) return { error: "This link is not valid." };
  if (!rateLimit(`confirm-email:${await clientKey()}`, { max: 30, windowMs: 60 * 60 * 1000 })) return { error: "Too many attempts. Try again later." };
  // A first confirmation also signs the person in, which would skip the code of someone who has since turned on
  // two-factor authentication. Their address is confirmed already (they could not sign in otherwise): no link needed.
  if (info.kind === "verify") {
    const [owner] = await db.select({ twoFactor: users.twoFactorEnabled }).from(users).where(sql`lower(${users.email}) = ${info.email.toLowerCase()}`);
    if (owner?.twoFactor) return { error: "This link is no longer needed. Sign in with your password and code." };
  }
  try {
    await auth.api.verifyEmail({ query: { token }, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) {
      const code = (error.body as { code?: string } | undefined)?.code;
      if (code === "TOKEN_EXPIRED") return { error: "This link has expired. Ask for a new one from your account settings." };
      if (code === "INVALID_USER") return { error: "This link is for a different account. Sign out and open it again." };
      return { error: "This link is not valid, or was already used." };
    }
    console.error("[auth] email confirmation failed:", (error as Error).message);
    return { error: "Something went wrong. Try again." };
  }
  // Opening the link at the new address proves the person owns it, whatever the old address was.
  if (info.kind === "change-finish") {
    await db.update(users).set({ emailVerified: true }).where(sql`lower(${users.email}) = ${info.email.toLowerCase()}`);
  }
  // A first confirmation also signed the person in; send them where they were going (an invitation, say).
  const jar = await cookies();
  const next = info.kind === "verify" ? jar.get(AFTER_VERIFY_COOKIE)?.value : undefined;
  if (next) jar.delete(AFTER_VERIFY_COOKIE);
  return { done: info.kind, next: next ? safeNext(next) : undefined };
}
