import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { workspaceMembers, workspaces } from "@/server/db/schema";
import type { WorkspaceRole } from "@/lib/roles";
import type { CurrentUser } from "@/server/auth/session";
import { setRequestUser, setRequestWorkspace } from "@/server/db/scope";
import { createWorkspace } from "./create-workspace";

export const ACTIVE_WORKSPACE_COOKIE = "ptm-workspace";

/** A Workspace as seen by one of its members. Ids here are internal: never pass them to client components. */
export type WorkspaceContext = {
  id: number;
  uuid: string;
  name: string;
  memberId: number;
  memberUuid: string;
  role: WorkspaceRole;
};

/** Every Workspace the user belongs to, oldest membership first. */
export const listUserWorkspaces = cache(async (userId: number): Promise<WorkspaceContext[]> => {
  return db
    .select({
      id: workspaces.id,
      uuid: workspaces.uuid,
      name: workspaces.name,
      memberId: workspaceMembers.id,
      memberUuid: workspaceMembers.uuid,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)))
    .where(and(eq(workspaceMembers.userId, userId), isNull(workspaceMembers.removedAt)))
    .orderBy(asc(workspaceMembers.joinedAt), asc(workspaceMembers.id));
});

/**
 * The Workspace the user is working in: the one they last switched to, else their first.
 * A user with no Workspace (an interrupted sign-up) gets one created, so this never returns nothing.
 */
export const getActiveWorkspace = cache(async (user: CurrentUser): Promise<WorkspaceContext> => {
  await setRequestUser(user.id);
  let all = await listUserWorkspaces(user.id);
  if (all.length === 0) {
    await createWorkspace({ userId: user.id, name: `${user.name}'s workspace` });
    all = await db
      .select({
        id: workspaces.id,
        uuid: workspaces.uuid,
        name: workspaces.name,
        memberId: workspaceMembers.id,
        memberUuid: workspaceMembers.uuid,
        role: workspaceMembers.role,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(and(eq(workspaceMembers.userId, user.id), isNull(workspaceMembers.removedAt)));
  }
  const preferred = (await cookies()).get(ACTIVE_WORKSPACE_COOKIE)?.value;
  const active = all.find((w) => w.uuid === preferred) ?? all[0];
  // From here on the database lets this request see this Workspace's rows (and no other's).
  await setRequestWorkspace(active.id);
  return active;
});
