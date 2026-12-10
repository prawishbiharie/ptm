import "server-only";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { invitations, users } from "@/server/db/schema";

/**
 * Who may create an account. This is about the whole installation (not one Workspace), so it is set in the
 * environment of the host, like the other settings that decide how the app runs:
 *
 * - `SIGNUP_MODE=open` (default): anyone may sign up. `SIGNUP_ALLOWED_DOMAINS=example.com,example.org`
 *   narrows that to those email domains.
 * - `SIGNUP_MODE=invite`: only an address with a pending, unexpired invitation may sign up.
 *
 * Two exceptions keep it from locking anyone out: a pending invitation always works (a member chose that person),
 * and the very first account may always be created, so a fresh installation can be set up. A value that is not
 * recognised counts as `invite`, so a typo never opens the door.
 */
export type SignUpMode = "open" | "invite";

export type SignUpPolicy = {
  mode: SignUpMode;
  /** Lower-case domains allowed in open mode; empty means any. */
  domains: string[];
  /** True when anyone may reach the sign-up form (open mode, or the first account is still to be created). */
  openToAll: boolean;
};

export type SignUpDecision = { ok: true } | { ok: false; reason: "invite-only" | "domain" };

function readMode(): SignUpMode {
  const value = (process.env.SIGNUP_MODE ?? "open").trim().toLowerCase();
  return value === "open" ? "open" : "invite";
}

function readDomains(): string[] {
  return (process.env.SIGNUP_ALLOWED_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

async function hasNoUsers() {
  const [row] = await db.select({ n: count() }).from(users);
  return (row?.n ?? 0) === 0;
}

/** True when some Workspace has a pending, unexpired invitation for this address. */
async function hasPendingInvitation(email: string) {
  // Looks across all Workspaces by email, before the person has an account: owner connection.
  const [row] = await systemDb
    .select({ id: invitations.id })
    .from(invitations)
    .where(and(eq(invitations.email, email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date())))
    .limit(1);
  return Boolean(row);
}

export async function getSignUpPolicy(): Promise<SignUpPolicy> {
  const mode = readMode();
  return { mode, domains: readDomains(), openToAll: mode === "open" || (await hasNoUsers()) };
}

/** Decides whether this address may create an account. `email` must already be trimmed and lower-case. */
export async function checkSignUp(email: string): Promise<SignUpDecision> {
  if (await hasPendingInvitation(email)) return { ok: true };
  const mode = readMode();
  if (mode === "invite") return (await hasNoUsers()) ? { ok: true } : { ok: false, reason: "invite-only" };
  const domains = readDomains();
  if (domains.length > 0 && !domains.includes(email.slice(email.lastIndexOf("@") + 1))) return { ok: false, reason: "domain" };
  return { ok: true };
}

/** The sentence people see when `checkSignUp` says no. */
export function signUpRefusal(reason: "invite-only" | "domain"): string {
  return reason === "domain"
    ? "Sign-up is limited to certain email domains, and this address is not one of them. Ask for an invitation instead."
    : "Sign-up is by invitation only. Ask a member of a Workspace to invite you.";
}
