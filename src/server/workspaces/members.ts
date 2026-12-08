import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { tasks, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { canChangeMember, rolesAssignableBy, type WorkspaceRole } from "@/lib/roles";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "./context";

/** One person in the Workspace as the Members page shows them. Public ids only. */
export type MemberRow = {
  uuid: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  /** ISO timestamp. */
  joinedAt: string;
};

export type MemberResult = { ok: true } | { ok: false; error: string };

/** The Workspace's current members, in the order they joined. */
export async function listMembers(ws: WorkspaceContext): Promise<MemberRow[]> {
  const rows = await db
    .select({ uuid: workspaceMembers.uuid, name: users.name, email: users.email, role: workspaceMembers.role, joinedAt: workspaceMembers.joinedAt })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)))
    .orderBy(asc(workspaceMembers.joinedAt), asc(workspaceMembers.id));
  return rows.map((r) => ({ ...r, joinedAt: r.joinedAt.toISOString() }));
}

async function findActiveMember(ws: WorkspaceContext, memberUuid: string) {
  const [member] = await db
    .select({ id: workspaceMembers.id, role: workspaceMembers.role, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.uuid, memberUuid), eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)));
  return member;
}

/** Changes a member's role, within what the signed-in member's own role allows. */
export async function changeMemberRole(ws: WorkspaceContext, memberUuid: string, role: WorkspaceRole): Promise<MemberResult> {
  const target = await findActiveMember(ws, memberUuid);
  if (!target) return { ok: false, error: "That person is not in this Workspace." };
  if (target.id === ws.memberId || !canChangeMember(ws.role, target.role) || !rolesAssignableBy(ws.role).includes(role)) {
    return { ok: false, error: "You cannot change this person's role." };
  }
  if (target.role === role) return { ok: true };
  await db.transaction(async (tx) => {
    await tx.update(workspaceMembers).set({ role }).where(eq(workspaceMembers.id, target.id));
    await recordWorkspaceActivity(tx, ws, "member.role_changed", { member: target.name, from: target.role, to: role });
  });
  return { ok: true };
}

/**
 * The Owner hands the Workspace to another member and becomes an Admin. A Workspace has exactly one
 * Owner, so the old Owner is demoted before the new one is promoted, inside one transaction. The
 * Workspace row is locked first so two transfers at once cannot both succeed, and the caller's
 * role is read again here rather than trusted from the request.
 */
export async function transferOwnership(ws: WorkspaceContext, memberUuid: string): Promise<MemberResult> {
  return db.transaction(async (tx) => {
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, ws.id)).for("update");

    const [actor] = await tx
      .select({ role: workspaceMembers.role, name: users.name })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.id, ws.memberId), eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)));
    if (!actor || actor.role !== "owner") return { ok: false, error: "Only the Owner can transfer ownership." } as const;

    const [target] = await tx
      .select({ id: workspaceMembers.id, role: workspaceMembers.role, name: users.name })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(and(eq(workspaceMembers.uuid, memberUuid), eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)));
    if (!target) return { ok: false, error: "That person is not in this Workspace." } as const;
    if (target.id === ws.memberId) return { ok: false, error: "You are already the Owner." } as const;
    if (target.role === "guest") return { ok: false, error: "A Guest cannot own the Workspace." } as const;

    await tx.update(workspaceMembers).set({ role: "admin" }).where(eq(workspaceMembers.id, ws.memberId));
    await tx.update(workspaceMembers).set({ role: "owner" }).where(eq(workspaceMembers.id, target.id));
    await recordWorkspaceActivity(tx, ws, "workspace.ownership_transferred", { from: actor.name, to: target.name });
    return { ok: true } as const;
  });
}

/**
 * Takes a member out of the Workspace (an Owner or Admin removing someone, within their authority).
 * Their row stays so past comments and history still show who wrote them; tasks assigned to them
 * become unassigned.
 */
export async function removeMember(ws: WorkspaceContext, memberUuid: string): Promise<MemberResult> {
  const target = await findActiveMember(ws, memberUuid);
  if (!target) return { ok: false, error: "That person is not in this Workspace." };
  if (target.id === ws.memberId) return { ok: false, error: "Use Leave Workspace to remove yourself." };
  if (!canChangeMember(ws.role, target.role)) return { ok: false, error: "You cannot remove this person." };
  await db.transaction(async (tx) => {
    await takeOut(tx, ws, target.id);
    await recordWorkspaceActivity(tx, ws, "member.removed", { member: target.name, role: target.role });
  });
  return { ok: true };
}

/** The signed-in member leaves. The Owner cannot until ownership is handed over. */
export async function leaveWorkspace(ws: WorkspaceContext): Promise<MemberResult> {
  if (ws.role === "owner") return { ok: false, error: "The Owner cannot leave. Transfer ownership first." };
  await db.transaction(async (tx) => {
    await takeOut(tx, ws, ws.memberId);
    await recordWorkspaceActivity(tx, ws, "member.left");
  });
  return { ok: true };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Takes a member out of a Workspace and clears the tasks assigned to them. The caller records the activity. */
export async function takeOut(tx: Tx, ws: WorkspaceContext, memberId: number) {
  await tx.update(workspaceMembers).set({ removedAt: new Date() }).where(eq(workspaceMembers.id, memberId));
  await tx
    .update(tasks)
    .set({ assigneeMemberId: null })
    .where(and(eq(tasks.workspaceId, ws.id), eq(tasks.assigneeMemberId, memberId)));
}
