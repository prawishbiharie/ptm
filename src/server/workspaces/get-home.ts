import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { projects, workspaceMembers, workspaces } from "@/server/db/schema";
import type { CurrentUser } from "@/server/auth/session";
import { createWorkspace } from "./create-workspace";

/**
 * Where a signed-in user lands: their first Workspace and its first project.
 * A user with no Workspace (sign-up was interrupted) gets one created here, so this is safe to call repeatedly.
 */
export async function getHome(user: CurrentUser) {
  const find = () =>
    db
      .select({
        workspaceUuid: workspaces.uuid,
        workspaceName: workspaces.name,
        projectUuid: projects.uuid,
        projectName: projects.name,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
      .innerJoin(projects, and(eq(projects.workspaceId, workspaces.id), isNull(projects.deletedAt), isNull(projects.archivedAt)))
      .where(eq(workspaceMembers.userId, user.id))
      .orderBy(asc(workspaceMembers.joinedAt), asc(projects.id))
      .limit(1);

  const [home] = await find();
  if (home) return home;

  await createWorkspace({ userId: user.id, name: `${user.name}'s workspace` });
  const [created] = await find();
  return created;
}
