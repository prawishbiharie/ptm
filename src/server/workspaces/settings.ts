import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import { MAX_WORKSPACE_NAME_LENGTH, canEditWorkspace } from "@/lib/roles";
import { recordWorkspaceActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "./context";

export type RenameResult = { ok: true; name: string } | { ok: false; error: string };

/**
 * Renames the Workspace. Owner and Admin only. Names need not be unique (people tell Workspaces
 * apart by their members), and saving the same name again changes nothing and logs nothing.
 */
export async function renameWorkspace(ws: WorkspaceContext, rawName: string): Promise<RenameResult> {
  if (!canEditWorkspace(ws.role)) return { ok: false, error: "Only an Owner or Admin can rename the Workspace." };
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Enter a name." };
  if (name.length > MAX_WORKSPACE_NAME_LENGTH) return { ok: false, error: `Use ${MAX_WORKSPACE_NAME_LENGTH} characters or fewer.` };

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(and(eq(workspaces.id, ws.id), isNull(workspaces.deletedAt)))
      .for("update");
    if (!current) return { ok: false, error: "That Workspace is not available." } as const;
    if (current.name === name) return { ok: true, name } as const;

    await tx.update(workspaces).set({ name, updatedAt: new Date() }).where(eq(workspaces.id, ws.id));
    await recordWorkspaceActivity(tx, ws, "workspace.renamed", { from: current.name, to: name });
    return { ok: true, name } as const;
  });
}

export type WorkspaceOverview = {
  /** ISO timestamp. */
  createdAt: string;
  memberCount: number;
};

/** When the Workspace was created and how many people are in it now. */
export async function getWorkspaceOverview(ws: WorkspaceContext): Promise<WorkspaceOverview> {
  const [[workspace], [members]] = await Promise.all([
    db.select({ createdAt: workspaces.createdAt }).from(workspaces).where(eq(workspaces.id, ws.id)),
    db
      .select({ total: count() })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt))),
  ]);
  return { createdAt: workspace.createdAt.toISOString(), memberCount: members.total };
}
