import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import { insertProject } from "@/server/projects/create-project";

/** Most Workspaces one person may own (a guard against runaway creation, not a product limit). */
export const MAX_OWNED_WORKSPACES = 10;

/** How many live Workspaces the user currently owns. */
export async function countOwnedWorkspaces(userId: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.role, "owner"), isNull(workspaceMembers.removedAt)));
  return row?.n ?? 0;
}

/**
 * Creates a Workspace for a user: the user becomes its owner, and it starts with the default
 * "General" project (key GEN) holding the four default statuses. All in one transaction.
 * Runs on the owner connection: the Workspace does not exist yet, so no request scope can name it.
 */
export async function createWorkspace({ userId, name }: { userId: number; name: string }) {
  return systemDb.transaction(async (tx) => {
    const [workspace] = await tx.insert(workspaces).values({ name }).returning();

    const [member] = await tx
      .insert(workspaceMembers)
      .values({ workspaceId: workspace.id, userId, role: "owner" })
      .returning();

    const project = await insertProject(tx, { workspaceId: workspace.id, memberId: member.id, name: "General", key: "GEN" });

    return { workspace, member, project };
  });
}
