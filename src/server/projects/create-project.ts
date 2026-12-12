import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { projectKeyAliases, projects, statuses } from "@/server/db/schema";
import { recordProjectActivity } from "@/server/activity/log";
import type { WorkspaceContext } from "@/server/workspaces/context";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const DEFAULT_STATUSES = [
  { name: "To do", category: "not_started", isDefault: true },
  { name: "In progress", category: "active", isDefault: false },
  { name: "Done", category: "done", isDefault: false },
  { name: "Canceled", category: "canceled", isDefault: false },
] as const;

/**
 * Inserts a project and its four default statuses inside the caller's transaction.
 * The key must already be valid and free (the database enforces both as a last line of defense).
 */
export async function insertProject(
  tx: Transaction,
  input: { workspaceId: number; memberId: number; name: string; key: string; description?: string | null },
) {
  const [project] = await tx
    .insert(projects)
    .values({ workspaceId: input.workspaceId, name: input.name, key: input.key, description: input.description ?? null, createdByMemberId: input.memberId })
    .returning();

  await tx.insert(statuses).values(
    DEFAULT_STATUSES.map((status, index) => ({
      workspaceId: input.workspaceId,
      projectId: project.id,
      name: status.name,
      category: status.category,
      isDefault: status.isDefault,
      position: (index + 1) * 1000,
    })),
  );
  return project;
}

export type CreateProjectResult = { ok: true; uuid: string } | { ok: false; error: string };

/** Whether a key is taken in a Workspace, counting old keys that stay reserved (aliases). */
export async function keyTaken(workspaceId: number, key: string) {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, key)));
  if (project) return true;
  const [alias] = await db
    .select({ id: projectKeyAliases.id })
    .from(projectKeyAliases)
    .where(and(eq(projectKeyAliases.workspaceId, workspaceId), eq(projectKeyAliases.key, key)));
  return !!alias;
}

/** Creates a project for a member. The caller has already checked the key's format and the member's role. */
export async function createProject(ws: WorkspaceContext, input: { name: string; key: string; description?: string | null }): Promise<CreateProjectResult> {
  if (await keyTaken(ws.id, input.key)) return { ok: false, error: `The key ${input.key} is already used in this Workspace.` };
  try {
    const project = await db.transaction(async (tx) => {
      const created = await insertProject(tx, { workspaceId: ws.id, memberId: ws.memberId, ...input });
      await recordProjectActivity(tx, ws, created.id, "project.created", { project: input.name });
      return created;
    });
    return { ok: true, uuid: project.uuid };
  } catch (error) {
    // Two people picking the same key at once: the unique constraint decides.
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") {
      return { ok: false, error: `The key ${input.key} is already used in this Workspace.` };
    }
    throw error;
  }
}
