import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { invitations, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { canManageMembers, rolesAssignableBy, type WorkspaceRole } from "@/lib/roles";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { CurrentUser } from "@/server/auth/session";
import { appUrl } from "@/server/app-url";
import { rateLimit } from "@/server/auth/rate-limit";
import { sendWorkspaceEmail } from "@/server/email/mailer";
import { inviteEmail } from "@/server/email/templates";
import { roleLabel } from "@/lib/roles";
import type { WorkspaceContext } from "./context";

/** How long an invitation link works. */
const VALID_DAYS = 14;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A pending invitation as the Members page lists it. The link itself is never stored. */
export type PendingInvitation = {
  uuid: string;
  email: string;
  role: WorkspaceRole;
  invitedBy: string;
  /** ISO timestamp. */
  expiresAt: string;
};

/** Whether the invitation email went out: `sent`, `off` (the Workspace has no email set up) or `failed` (with the reason). */
export type InviteEmailState = { emailed: "sent" | "off" } | { emailed: "failed"; emailError: string };

export type InviteResult = ({ ok: true; token: string; email: string } & InviteEmailState) | { ok: false; error: string };

/**
 * Invites an email address to the Workspace and returns the one-time link token (only its hash is
 * stored). A new invitation to the same address replaces the pending one, which also makes this
 * the way to get a fresh link.
 */
export async function createInvitation(ws: WorkspaceContext, rawEmail: string, role: WorkspaceRole): Promise<InviteResult> {
  if (!canManageMembers(ws.role) || !rolesAssignableBy(ws.role).includes(role)) {
    return { ok: false, error: "You cannot invite people with that role." };
  }
  const email = rawEmail.trim().toLowerCase();
  // Each invitation may send an email from the Workspace's own mail server, so a runaway or abusive account cannot be allowed to use it as a mail cannon.
  if (!rateLimit(`invite:${ws.memberId}`, { max: 30, windowMs: 60 * 60 * 1000 }) || !rateLimit(`invite-ws:${ws.id}`, { max: 100, windowMs: 24 * 60 * 60 * 1000 })) {
    return { ok: false, error: "Too many invitations just now. Try again later." };
  }

  const [existing] = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt), sql`lower(${users.email}) = ${email}`));
  if (existing) return { ok: false, error: "That person is already in this Workspace." };

  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(invitations.workspaceId, ws.id), eq(invitations.email, email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)));
    await tx.insert(invitations).values({
      workspaceId: ws.id,
      email,
      role,
      invitedByMemberId: ws.memberId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + VALID_DAYS * 86_400_000),
    });
    await recordWorkspaceActivity(tx, ws, "member.invited", { email, role });
  });
  return { ok: true, token, email, ...(await emailInvitation(ws, email, role, token)) };
}

/** Emails the invitation link when the Workspace has email set up. The link also stays available to copy. */
async function emailInvitation(ws: WorkspaceContext, email: string, role: WorkspaceRole, token: string): Promise<InviteEmailState> {
  const [row] = await db
    .select({ workspaceName: workspaces.name, invitedBy: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.id, ws.memberId));
  if (!row) return { emailed: "off" };
  const content = inviteEmail({
    workspaceName: row.workspaceName,
    invitedBy: row.invitedBy,
    roleLabel: roleLabel[role],
    url: `${await appUrl()}/invite/${token}`,
    validDays: VALID_DAYS,
  });
  const result = await sendWorkspaceEmail(ws.id, email, content);
  if (result.ok) return { emailed: "sent" };
  return result.notConfigured ? { emailed: "off" } : { emailed: "failed", emailError: result.error };
}

/** Invitations still waiting for an answer, newest first. */
export async function listPendingInvitations(ws: WorkspaceContext): Promise<PendingInvitation[]> {
  const rows = await db
    .select({
      uuid: invitations.uuid,
      email: invitations.email,
      role: invitations.role,
      invitedBy: users.name,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, invitations.invitedByMemberId), eq(workspaceMembers.workspaceId, invitations.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(invitations.workspaceId, ws.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date())))
    .orderBy(desc(invitations.createdAt));
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
}

/** Withdraws a pending invitation, so its link stops working. */
export async function revokeInvitation(ws: WorkspaceContext, invitationUuid: string) {
  if (!canManageMembers(ws.role)) return false;
  return db.transaction(async (tx) => {
    const [revoked] = await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(invitations.uuid, invitationUuid), eq(invitations.workspaceId, ws.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)),
      )
      .returning({ email: invitations.email });
    if (!revoked) return false;
    await recordWorkspaceActivity(tx, ws, "invitation.revoked", { email: revoked.email });
    return true;
  });
}

/** What the invitation page shows before anyone is signed in. */
export type InvitationPreview = {
  workspaceName: string;
  invitedBy: string;
  role: WorkspaceRole;
  email: string;
  /** "valid", or why the link no longer works. */
  state: "valid" | "expired" | "revoked" | "accepted";
};

/** Looks an invitation up by its link token. Null when no invitation has that token. */
export async function previewInvitation(token: string): Promise<InvitationPreview | null> {
  // The link token is the credential and the person has no Workspace yet: this reads on the owner connection, by token hash only.
  const [row] = await systemDb
    .select({
      workspaceName: workspaces.name,
      invitedBy: users.name,
      role: invitations.role,
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      revokedAt: invitations.revokedAt,
    })
    .from(invitations)
    .innerJoin(workspaces, and(eq(workspaces.id, invitations.workspaceId), isNull(workspaces.deletedAt)))
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.id, invitations.invitedByMemberId), eq(workspaceMembers.workspaceId, invitations.workspaceId)))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(invitations.tokenHash, hashToken(token)));
  if (!row) return null;
  const state = row.acceptedAt ? "accepted" : row.revokedAt ? "revoked" : row.expiresAt <= new Date() ? "expired" : "valid";
  return { workspaceName: row.workspaceName, invitedBy: row.invitedBy, role: row.role, email: row.email, state };
}

export type AcceptResult = { ok: true; workspaceUuid: string } | { ok: false; error: string };

/**
 * Accepts an invitation for the signed-in user. The account's email must be the invited address:
 * the link proves the invitation, the email says who it was meant for. (When email verification
 * exists, the rule in docs/architecture.md, that the email is verified first, applies here.)
 */
export async function acceptInvitation(user: CurrentUser, token: string): Promise<AcceptResult> {
  // Joining a Workspace the person is not in yet: owner connection, and the invitation (found by token hash) names the Workspace.
  return systemDb.transaction(async (tx) => {
    const [invite] = await tx
      .select({
        id: invitations.id,
        workspaceId: invitations.workspaceId,
        workspaceUuid: workspaces.uuid,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
        acceptedAt: invitations.acceptedAt,
        revokedAt: invitations.revokedAt,
      })
      .from(invitations)
      .innerJoin(workspaces, and(eq(workspaces.id, invitations.workspaceId), isNull(workspaces.deletedAt)))
      .where(eq(invitations.tokenHash, hashToken(token)))
      .for("update", { of: invitations });
    if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt <= new Date()) {
      return { ok: false, error: "This invitation is no longer valid." } as const;
    }
    if (invite.email !== user.email.trim().toLowerCase()) {
      return { ok: false, error: `This invitation was sent to ${invite.email}. Sign in with that address to accept it.` } as const;
    }

    const [existing] = await tx
      .select({ id: workspaceMembers.id, role: workspaceMembers.role, removedAt: workspaceMembers.removedAt })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, invite.workspaceId), eq(workspaceMembers.userId, user.id)));

    let memberId: number;
    if (!existing) {
      const [created] = await tx
        .insert(workspaceMembers)
        .values({ workspaceId: invite.workspaceId, userId: user.id, role: invite.role })
        .returning({ id: workspaceMembers.id });
      memberId = created.id;
    } else {
      memberId = existing.id;
      // A person who left comes back with the invited role; someone still in keeps theirs.
      if (existing.removedAt) {
        await tx
          .update(workspaceMembers)
          .set({ removedAt: null, role: invite.role, joinedAt: new Date() })
          .where(eq(workspaceMembers.id, existing.id));
      }
    }
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
    await recordWorkspaceActivity(tx, { id: invite.workspaceId, memberId }, "member.joined", { role: invite.role });
    return { ok: true, workspaceUuid: invite.workspaceUuid } as const;
  });
}
