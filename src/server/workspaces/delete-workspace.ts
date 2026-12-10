import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { CurrentUser } from "@/server/auth/session";
import type { WorkspaceContext } from "./context";
import { MAX_OWNED_WORKSPACES, countOwnedWorkspaces } from "./create-workspace";

/**
 * How long a deleted Workspace can be restored by its Owner. After that the Workspace is only waiting to be
 * erased for good by `scripts/purge.mjs`, which uses the same number of days (30 by default).
 */
export const RESTORE_WINDOW_DAYS = 30;

const windowStart = () => new Date(Date.now() - RESTORE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

export type DeleteResult = { ok: true } | { ok: false; error: string };

/**
 * Deletes a Workspace for everyone at once (Owner only). Nothing is erased: the Workspace is marked deleted, which hides
 * it and everything in it from every member and every query, and its Owner can restore it for `RESTORE_WINDOW_DAYS`.
 * The Owner has to type the Workspace's name, so a stray click cannot do it.
 */
export async function deleteWorkspace(ws: WorkspaceContext, typedName: string): Promise<DeleteResult> {
  if (ws.role !== "owner") return { ok: false, error: "Only the Owner can delete a Workspace." };
  if (tidy(typedName) !== tidy(ws.name)) return { ok: false, error: "Type the Workspace name exactly to confirm." };

  return db.transaction(async (tx) => {
    // The history entry goes in first so it is kept with the Workspace (it shows again after a restore).
    await recordWorkspaceActivity(tx, ws, "workspace.deleted");
    const [deleted] = await tx
      .update(workspaces)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(workspaces.id, ws.id), isNull(workspaces.deletedAt)))
      .returning({ id: workspaces.id });
    if (!deleted) throw new Error("workspace already deleted");
    return { ok: true } as const;
  });
}

export type DeletedWorkspace = { uuid: string; name: string; deletedAt: string; daysLeft: number };

/** Workspaces the user owned that were deleted within the restore window, newest first. */
export async function listRecentlyDeleted(userId: number): Promise<DeletedWorkspace[]> {
  const rows = await db
    .select({ uuid: workspaces.uuid, name: workspaces.name, deletedAt: workspaces.deletedAt })
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        isNotNull(workspaces.deletedAt),
        gt(workspaces.deletedAt, windowStart()),
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.role, "owner"),
        // A person who deleted their account has `removedAt` set, so a Workspace that went with the account is not offered.
        isNull(workspaceMembers.removedAt),
      ),
    )
    .orderBy(desc(workspaces.deletedAt));
  return rows.map((row) => {
    const deletedAt = row.deletedAt as Date;
    const daysLeft = Math.max(1, Math.ceil((deletedAt.getTime() + RESTORE_WINDOW_DAYS * 86_400_000 - Date.now()) / 86_400_000));
    return { uuid: row.uuid, name: row.name, deletedAt: deletedAt.toISOString(), daysLeft };
  });
}

/** How many Workspaces `listRecentlyDeleted` would return; the Workspace menu only shows its entry when this is above zero. */
export async function countRecentlyDeleted(userId: number): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(workspaces)
    .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(
      and(
        isNotNull(workspaces.deletedAt),
        gt(workspaces.deletedAt, windowStart()),
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.role, "owner"),
        isNull(workspaceMembers.removedAt),
      ),
    );
  return row?.n ?? 0;
}

export type RestoreResult = { ok: true; workspaceUuid: string } | { ok: false; error: string };

/** Brings back a Workspace the user owned, if it was deleted within the restore window. Members and everything else return with it. */
export async function restoreWorkspace(user: CurrentUser, workspaceUuid: string): Promise<RestoreResult> {
  if ((await countOwnedWorkspaces(user.id)) >= MAX_OWNED_WORKSPACES) {
    return { ok: false, error: `You can own up to ${MAX_OWNED_WORKSPACES} Workspaces. Delete or hand over one first.` };
  }
  // The Workspace being restored is not the active one (it is deleted), so this runs on the owner connection; ownership is checked below.
  return systemDb.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: workspaces.id, memberId: workspaceMembers.id })
      .from(workspaces)
      .innerJoin(workspaceMembers, eq(workspaceMembers.workspaceId, workspaces.id))
      .where(
        and(
          eq(workspaces.uuid, workspaceUuid),
          isNotNull(workspaces.deletedAt),
          gt(workspaces.deletedAt, windowStart()),
          eq(workspaceMembers.userId, user.id),
          eq(workspaceMembers.role, "owner"),
          isNull(workspaceMembers.removedAt),
        ),
      )
      .for("update", { of: workspaces });
    if (!row) return { ok: false, error: "This Workspace cannot be restored any more." } as const;

    await tx.update(workspaces).set({ deletedAt: null, updatedAt: new Date() }).where(eq(workspaces.id, row.id));
    await recordWorkspaceActivity(tx, { id: row.id, memberId: row.memberId }, "workspace.restored");
    return { ok: true, workspaceUuid } as const;
  });
}
