import "server-only";
import { db } from "@/server/db";
import { projects, statuses, workspaceMembers, workspaces } from "@/server/db/schema";

const DEFAULT_STATUSES = [
  { name: "To do", category: "not_started", isDefault: true },
  { name: "In progress", category: "active", isDefault: false },
  { name: "Done", category: "done", isDefault: false },
  { name: "Canceled", category: "canceled", isDefault: false },
] as const;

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

    const [project] = await tx
      .insert(projects)
      .values({
        workspaceId: workspace.id,
        name: "General",
        key: "GEN",
        createdByMemberId: member.id,
      })
      .returning();

    await tx.insert(statuses).values(
      DEFAULT_STATUSES.map((status, index) => ({
        workspaceId: workspace.id,
        projectId: project.id,
        name: status.name,
        category: status.category,
        isDefault: status.isDefault,
        position: (index + 1) * 1000,
      })),
    );

    return { workspace, member, project };
  });
}
