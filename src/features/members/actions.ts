"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { workspaceRoles } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { ACTIVE_WORKSPACE_COOKIE, getActiveWorkspace } from "@/server/workspaces/context";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/server/workspaces/invitations";
import { changeMemberRole, leaveWorkspace, removeMember, transferOwnership } from "@/server/workspaces/members";

import type { InviteResult } from "@/server/workspaces/invitations";
export type InviteActionResult = InviteResult;
export type MemberActionResult = { ok: true } | { ok: false; error: string };

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const roleSchema = z.enum(workspaceRoles);

function refresh() {
  // Member lists and avatars appear on most pages.
  revalidatePath("/", "layout");
}

/** Invites an email address. Returns the one-time link token for the inviter to share. */
export async function inviteAction(email: string, role: string): Promise<InviteActionResult> {
  const parsedEmail = emailSchema.safeParse(email);
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedEmail.success) return { ok: false, error: "Enter a valid email address." };
  if (!parsedRole.success) return { ok: false, error: "Choose a role." };
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await createInvitation(workspace, parsedEmail.data, parsedRole.data);
  if (result.ok) refresh();
  return result;
}

export async function revokeInvitationAction(invitationUuid: string): Promise<MemberActionResult> {
  const id = z.uuid().safeParse(invitationUuid);
  if (!id.success) return { ok: false, error: "That invitation is not valid." };
  const workspace = await getActiveWorkspace(await requireUser());
  if (!(await revokeInvitation(workspace, id.data))) return { ok: false, error: "That invitation can no longer be withdrawn." };
  refresh();
  return { ok: true };
}

export async function changeRoleAction(memberUuid: string, role: string): Promise<MemberActionResult> {
  const id = z.uuid().safeParse(memberUuid);
  const parsedRole = roleSchema.safeParse(role);
  if (!id.success || !parsedRole.success) return { ok: false, error: "That change is not valid." };
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await changeMemberRole(workspace, id.data, parsedRole.data);
  if (result.ok) refresh();
  return result;
}

/** The Owner makes another member the Owner and becomes an Admin. */
export async function transferOwnershipAction(memberUuid: string): Promise<MemberActionResult> {
  const id = z.uuid().safeParse(memberUuid);
  if (!id.success) return { ok: false, error: "That person is not valid." };
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await transferOwnership(workspace, id.data);
  // Roles show in the sidebar menu, the Members page and the settings page.
  if (result.ok) refresh();
  return result;
}

export async function removeMemberAction(memberUuid: string): Promise<MemberActionResult> {
  const id = z.uuid().safeParse(memberUuid);
  if (!id.success) return { ok: false, error: "That person is not valid." };
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await removeMember(workspace, id.data);
  if (result.ok) refresh();
  return result;
}

/** The signed-in member leaves the active Workspace and lands in another one of theirs. */
export async function leaveWorkspaceAction(): Promise<MemberActionResult> {
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await leaveWorkspace(workspace);
  if (!result.ok) return result;
  (await cookies()).delete(ACTIVE_WORKSPACE_COOKIE);
  redirect("/");
}

/** Accepts an invitation as the signed-in user, makes that Workspace the active one and opens it. */
export async function acceptInvitationAction(token: string): Promise<MemberActionResult> {
  const parsed = z.string().min(20).max(100).safeParse(token);
  if (!parsed.success) return { ok: false, error: "This invitation is no longer valid." };
  const user = await requireUser();
  const result = await acceptInvitation(user, parsed.data);
  if (!result.ok) return result;
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, result.workspaceUuid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/");
}
