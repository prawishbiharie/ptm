import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { APIError } from "better-auth/api";
import { and, count, desc, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db, systemDb } from "@/server/db";
import { accounts, sessions, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { describeDevice } from "@/lib/user-agent";
import { recordWorkspaceActivity } from "@/server/activity/log";
import { auth } from "@/server/auth";
import { rateLimit } from "@/server/auth/rate-limit";
import { NO_PLATFORM_MAIL, platformMail } from "@/server/email/platform";
import type { CurrentUser } from "@/server/auth/session";
import { takeOut } from "@/server/workspaces/members";

export const MAX_NAME_LENGTH = 80;

export type AccountResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Changes the signed-in person's display name. It shows in every Workspace they are in. */
export async function updateName(user: CurrentUser, rawName: string): Promise<AccountResult<{ name: string }>> {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Enter your name." };
  if (name.length > MAX_NAME_LENGTH) return { ok: false, error: `Use ${MAX_NAME_LENGTH} characters or fewer.` };
  if (name !== user.name) await db.update(users).set({ name, updatedAt: new Date() }).where(eq(users.id, user.id));
  return { ok: true, name };
}

/** Emails a new verification link to the person's current address. */
export async function requestVerification(user: CurrentUser): Promise<AccountResult> {
  if (user.emailVerified) return { ok: false, error: "Your email address is already verified." };
  if (!platformMail()) return { ok: false, error: NO_PLATFORM_MAIL };
  if (!rateLimit(`verify:${user.id}`, { max: 3, windowMs: 10 * 60 * 1000 })) return { ok: false, error: "Too many emails. Try again in a few minutes." };
  try {
    await auth.api.sendVerificationEmail({ body: { email: user.email }, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "Could not send the email. Try again." };
    throw error;
  }
  return { ok: true };
}

export type EmailChangeStep = "approve-from-current" | "confirm-at-new";

/**
 * Starts an address change after checking the current password. The address changes only when links
 * are confirmed: a verified person confirms from their current address first, then from the new one;
 * someone who never verified confirms from the new one only. If the new address belongs to another
 * account the answer is the same and nothing is sent, so this cannot be used to find out who is registered.
 */
export async function requestEmailChange(user: CurrentUser, rawNewEmail: string, password: string): Promise<AccountResult<{ step: EmailChangeStep; sentTo: string }>> {
  const parsed = z.string().trim().toLowerCase().pipe(z.email().max(254)).safeParse(rawNewEmail);
  if (!parsed.success) return { ok: false, error: "Enter a valid email address." };
  const newEmail = parsed.data;
  if (newEmail === user.email.toLowerCase()) return { ok: false, error: "That is already your email address." };
  if (!rateLimit(`email-change:${user.id}`, { max: 5, windowMs: 15 * 60 * 1000 })) return { ok: false, error: "Too many attempts. Try again in a few minutes." };
  if (!(await checkPassword(user.id, password))) return { ok: false, error: "Your password is not right." };
  if (!platformMail()) return { ok: false, error: NO_PLATFORM_MAIL };
  try {
    await auth.api.changeEmail({ body: { newEmail }, headers: await headers() });
  } catch (error) {
    if (error instanceof APIError) return { ok: false, error: "Could not start the change. Try again." };
    throw error;
  }
  return user.emailVerified ? { ok: true, step: "approve-from-current", sentTo: user.email } : { ok: true, step: "confirm-at-new", sentTo: newEmail };
}

/** What a person chooses to be told about: the master email switch, email per kind, and the inbox per kind. */
export type NotificationPreferences = {
  email: boolean;
  emailMentions: boolean;
  emailAssignments: boolean;
  emailReminders: boolean;
  inAppMentions: boolean;
  inAppAssignments: boolean;
};

export const notificationPreferenceKeys = ["email", "emailMentions", "emailAssignments", "emailReminders", "inAppMentions", "inAppAssignments"] as const;
export type NotificationPreferenceKey = (typeof notificationPreferenceKeys)[number];

const preferenceColumns = {
  email: users.emailNotifications,
  emailMentions: users.emailMentions,
  emailAssignments: users.emailAssignments,
  emailReminders: users.emailReminders,
  inAppMentions: users.inAppMentions,
  inAppAssignments: users.inAppAssignments,
} as const;

/** The person's notification choices (when a Workspace has no email set up, the email ones simply have no effect). */
export async function getNotificationPreferences(user: CurrentUser): Promise<NotificationPreferences> {
  const [row] = await db.select(preferenceColumns).from(users).where(eq(users.id, user.id));
  return row ?? { email: true, emailMentions: true, emailAssignments: true, emailReminders: true, inAppMentions: true, inAppAssignments: true };
}

/** Whether sign-in asks this person for an authenticator code (two-factor authentication). */
export async function getTwoFactorEnabled(user: CurrentUser): Promise<boolean> {
  const [row] = await db.select({ on: users.twoFactorEnabled }).from(users).where(eq(users.id, user.id));
  return row?.on ?? false;
}

/** Changes one notification choice for this person, in every Workspace. */
export async function setNotificationPreference(user: CurrentUser, key: NotificationPreferenceKey, on: boolean): Promise<AccountResult> {
  const column = { email: "emailNotifications", emailMentions: "emailMentions", emailAssignments: "emailAssignments", emailReminders: "emailReminders", inAppMentions: "inAppMentions", inAppAssignments: "inAppAssignments" }[key];
  await db.update(users).set({ [column]: on, updatedAt: new Date() }).where(eq(users.id, user.id));
  return { ok: true };
}

/** Whether `password` is this person's current password. */
export async function checkPassword(userId: number, password: string): Promise<boolean> {
  const [account] = await db
    .select({ hash: accounts.password })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  if (!account?.hash) return false;
  const context = await auth.$context;
  return context.password.verify({ hash: account.hash, password });
}

/** An opaque handle for a session, so the browser can ask to end one without ever holding its secret token. */
const handleOf = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 24);

export type Device = {
  handle: string;
  name: string;
  /** ISO timestamp of the session's last activity. */
  lastActive: string;
  isCurrent: boolean;
};

/** The places this person is signed in, most recently active first. */
export async function listDevices(user: CurrentUser): Promise<Device[]> {
  const current = (await auth.api.getSession({ headers: await headers() }))?.session.token;
  const rows = await db
    .select({ token: sessions.token, userAgent: sessions.userAgent, updatedAt: sessions.updatedAt, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(eq(sessions.userId, user.id))
    .orderBy(desc(sessions.updatedAt));
  const now = Date.now();
  return rows
    .filter((r) => r.expiresAt.getTime() > now)
    .map((r) => ({ handle: handleOf(r.token), name: describeDevice(r.userAgent), lastActive: r.updatedAt.toISOString(), isCurrent: r.token === current }));
}

/** Signs one other device out. The current device is left alone (use Sign out for that). */
export async function signOutDevice(user: CurrentUser, handle: string): Promise<AccountResult> {
  const current = (await auth.api.getSession({ headers: await headers() }))?.session.token;
  const rows = await db.select({ id: sessions.id, token: sessions.token }).from(sessions).where(eq(sessions.userId, user.id));
  const target = rows.find((r) => handleOf(r.token) === handle);
  if (!target) return { ok: false, error: "That device is already signed out." };
  if (target.token === current) return { ok: false, error: "That is this device. Use Sign out instead." };
  await db.delete(sessions).where(and(eq(sessions.id, target.id), eq(sessions.userId, user.id)));
  return { ok: true };
}

/** Signs out everywhere except the device making the request. */
export async function signOutOtherDevices(user: CurrentUser): Promise<AccountResult> {
  const current = (await auth.api.getSession({ headers: await headers() }))?.session.token;
  if (!current) return { ok: false, error: "Sign in again first." };
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.token, current)));
  return { ok: true };
}

export type DeletionBlock = { workspace: string };

/**
 * Workspaces that stop an account from being deleted: ones this person owns that still have other
 * people in them. Ownership has to be handed over first (Members page), so nobody is left without an Owner.
 */
export async function deletionBlockers(user: CurrentUser): Promise<DeletionBlock[]> {
  const owned = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .where(and(eq(workspaceMembers.userId, user.id), eq(workspaceMembers.role, "owner"), isNull(workspaceMembers.removedAt)));
  const blockers: DeletionBlock[] = [];
  for (const w of owned) {
    // Counts the people of Workspaces other than the active one: owner connection.
    const [{ others }] = await systemDb
      .select({ others: count() })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, w.id), isNull(workspaceMembers.removedAt), ne(workspaceMembers.userId, user.id)));
    if (others > 0) blockers.push({ workspace: w.name });
  }
  return blockers;
}

/** Workspaces that will be deleted with the account because this person is the only one in them. */
export async function workspacesDeletedWithAccount(user: CurrentUser): Promise<string[]> {
  const owned = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .where(and(eq(workspaceMembers.userId, user.id), eq(workspaceMembers.role, "owner"), isNull(workspaceMembers.removedAt)));
  const blocked = new Set((await deletionBlockers(user)).map((b) => b.workspace));
  return owned.map((w) => w.name).filter((name) => !blocked.has(name));
}

/**
 * Deletes the account after the password is confirmed. The person leaves every Workspace (their assigned
 * tasks become unassigned), a Workspace where they were the only member is deleted with them, and the
 * account is wiped: the login, sessions and password go, and the name and email are replaced, so
 * comments and history they wrote read "Deleted user" and the email can be used to sign up again.
 */
export async function deleteAccount(user: CurrentUser, password: string): Promise<AccountResult> {
  if (!(await checkPassword(user.id, password))) return { ok: false, error: "That password is not right." };
  if ((await deletionBlockers(user)).length > 0) {
    return { ok: false, error: "Hand over ownership of your shared Workspaces first (Members page)." };
  }

  // End this browser's session first, so the cookie is cleared with it.
  await auth.api.signOut({ headers: await headers() });

  // Leaves every Workspace at once, not only the active one: owner connection.
  await systemDb.transaction(async (tx) => {
    const memberships = await tx
      .select({ id: workspaceMembers.id, workspaceId: workspaceMembers.workspaceId, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
      .where(and(eq(workspaceMembers.userId, user.id), isNull(workspaceMembers.removedAt)));
    for (const m of memberships) {
      const ws = { id: m.workspaceId, memberId: m.id };
      await takeOut(tx, { ...ws, uuid: "", name: "", memberUuid: "", role: m.role }, m.id);
      if (m.role === "owner") {
        // Only possible when nobody else is left (checked above): the Workspace goes with its last person.
        await tx.update(workspaces).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(workspaces.id, m.workspaceId));
      } else {
        await recordWorkspaceActivity(tx, ws, "member.left");
      }
    }
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await tx.delete(accounts).where(eq(accounts.userId, user.id));
    await tx
      .update(users)
      .set({ name: "Deleted user", email: `deleted-${user.uuid}@deleted.invalid`, emailVerified: false, avatarUrl: null, updatedAt: new Date() })
      .where(eq(users.id, user.id));
  });
  return { ok: true };
}
