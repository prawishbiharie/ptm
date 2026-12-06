import "server-only";
import { db } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import { insertProject } from "@/server/projects/create-project";

/**
 * Creates a Workspace for a user: the user becomes its owner, and it starts with the default
 * "General" project (key GEN) holding the four default statuses. All in one transaction.
 */
export async function createWorkspace({ userId, name }: { userId: number; name: string }) {
  return db.transaction(async (tx) => {
    const [workspace] = await tx.insert(workspaces).values({ name }).returning();

    const [member] = await tx
      .insert(workspaceMembers)
      .values({ workspaceId: workspace.id, userId, role: "owner" })
      .returning();

    const project = await insertProject(tx, { workspaceId: workspace.id, memberId: member.id, name: "General", key: "GEN" });

    return { workspace, member, project };
  });
}
