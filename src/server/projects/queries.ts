import "server-only";
import { cache } from "react";
import { and, asc, count, desc, eq, exists, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, systemDb } from "@/server/db";
import { runInScope, setRequestWorkspace } from "@/server/db/scope";
import { projects, projectMembers, projectUserState, statuses, tasks, users, workspaceMembers, workspaces } from "@/server/db/schema";
import { parseViewPrefs, type ViewPrefs } from "@/lib/view-prefs";
import type { CurrentUser } from "@/server/auth/session";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** What the UI may know about a project. Public id only. */
export type ProjectSummary = {
  uuid: string;
  name: string;
  key: string;
  isFavorite: boolean;
};

/**
 * Projects the member can see in a Workspace: not deleted or archived, and open ones for everyone;
 * private ones only for project members, Owners and Admins (docs/permissions.md). `archived: true`
 * keeps archived projects in (only the settings page and the archived list want them).
 */
export function visibleProjects(ws: WorkspaceContext, { archived = false }: { archived?: boolean } = {}) {
  const seesPrivate = ws.role === "owner" || ws.role === "admin";
  return and(
    eq(projects.workspaceId, ws.id),
    isNull(projects.deletedAt),
    archived ? undefined : isNull(projects.archivedAt),
    seesPrivate
      ? undefined
      : or(
          eq(projects.isPrivate, false),
          exists(
            db
              .select({ one: sql`1` })
              .from(projectMembers)
              .where(and(eq(projectMembers.projectId, projects.id), eq(projectMembers.workspaceMemberId, ws.memberId))),
          ),
        ),
  );
}

const stateJoin = (ws: WorkspaceContext) =>
  and(
    eq(projectUserState.projectId, projects.id),
    eq(projectUserState.workspaceId, ws.id),
    eq(projectUserState.workspaceMemberId, ws.memberId),
  );

/**
 * Sidebar data: the member's favorites and their other projects, each in the member's own order (what they dragged
 * the list to; projects they never placed come last, oldest first), and how many projects there are.
 */
export const getSidebarProjects = cache(async (ws: WorkspaceContext) => {
  const rows = await db
    .select({
      uuid: projects.uuid,
      name: projects.name,
      key: projects.key,
      isFavorite: projectUserState.isFavorite,
    })
    .from(projects)
    .leftJoin(projectUserState, stateJoin(ws))
    .where(visibleProjects(ws))
    .orderBy(sql`${projectUserState.sidebarPosition} asc nulls last`, asc(projects.id));

  const toSummary = (r: (typeof rows)[number]): ProjectSummary => ({
    uuid: r.uuid,
    name: r.name,
    key: r.key,
    isFavorite: r.isFavorite ?? false,
  });
  const favorites = rows.filter((r) => r.isFavorite).map(toSummary);
  const others = rows.filter((r) => !r.isFavorite).map(toSummary);
  return { favorites, others, total: rows.length };
});

/**
 * Saves the order of one sidebar list (favorites or the other projects), as the member dragged it. Only projects the
 * member can see are kept; each gets its place in the order.
 */
export async function saveSidebarOrder(ws: WorkspaceContext, uuids: string[]) {
  const visible = await db.select({ id: projects.id, uuid: projects.uuid }).from(projects).where(and(visibleProjects(ws), inArray(projects.uuid, uuids)));
  const idOf = new Map(visible.map((p) => [p.uuid, p.id]));
  const ordered = uuids.filter((u) => idOf.has(u));
  if (ordered.length === 0) return;
  await db
    .insert(projectUserState)
    .values(ordered.map((uuid, index) => ({ workspaceId: ws.id, workspaceMemberId: ws.memberId, projectId: idOf.get(uuid)!, sidebarPosition: (index + 1) * 1000 })))
    .onConflictDoUpdate({
      target: [projectUserState.workspaceMemberId, projectUserState.projectId],
      set: { sidebarPosition: sql`excluded.sidebar_position` },
    });
}

/** All visible projects with their open-task counts, for the All projects page. */
export async function listProjects(ws: WorkspaceContext) {
  const rows = await db
    .select({
      uuid: projects.uuid,
      name: projects.name,
      key: projects.key,
      description: projects.description,
      isFavorite: projectUserState.isFavorite,
      openTasks: count(tasks.id),
    })
    .from(projects)
    .leftJoin(projectUserState, stateJoin(ws))
    .leftJoin(
      tasks,
      and(
        eq(tasks.projectId, projects.id),
        isNull(tasks.deletedAt),
        isNull(tasks.archivedAt),
        // The project page lists top-level tasks (subtasks show as progress under them), so the count agrees with it.
        isNull(tasks.parentTaskId),
        inArray(
          tasks.statusId,
          db.select({ id: statuses.id }).from(statuses).where(inArray(statuses.category, ["not_started", "active"])),
        ),
      ),
    )
    .where(visibleProjects(ws))
    .groupBy(projects.id, projectUserState.isFavorite)
    .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id));
  return rows.map((r) => ({ ...r, isFavorite: r.isFavorite ?? false }));
}

/**
 * Finds a project by its public id for a user, in whichever of their Workspaces it lives.
 * Returns null when it does not exist or the user cannot see it: callers answer 404 either way,
 * so a URL never reveals whether a project exists.
 */
export const findProjectForUser = cache(async (user: CurrentUser, projectUuid: string, includeArchived = false) => {
  // The one lookup that deliberately crosses Workspaces (a link may point into another Workspace of the same person), so it
  // reads on the owner connection. It is held to the user's own memberships by the join below; the visibility check after it
  // runs under the found Workspace's scope again.
  const [row] = await systemDb
    .select({
      project: { id: projects.id, uuid: projects.uuid, name: projects.name, key: projects.key, description: projects.description },
      workspace: {
        id: workspaces.id,
        uuid: workspaces.uuid,
        name: workspaces.name,
        memberId: workspaceMembers.id,
        memberUuid: workspaceMembers.uuid,
        role: workspaceMembers.role,
      },
      isFavorite: projectUserState.isFavorite,
      viewPrefs: projectUserState.viewPrefs,
    })
    .from(projects)
    .innerJoin(workspaces, and(eq(workspaces.id, projects.workspaceId), isNull(workspaces.deletedAt)))
    .innerJoin(workspaceMembers, and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, user.id), isNull(workspaceMembers.removedAt)))
    .leftJoin(
      projectUserState,
      and(
        eq(projectUserState.projectId, projects.id),
        eq(projectUserState.workspaceId, workspaces.id),
        eq(projectUserState.workspaceMemberId, workspaceMembers.id),
      ),
    )
    .where(eq(projects.uuid, projectUuid))
    .limit(1);
  if (!row) return null;

  const ws: WorkspaceContext = row.workspace;
  const [visible] = await runInScope({ userId: user.id, workspaceId: ws.id }, () =>
    db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, row.project.id), visibleProjects(ws, { archived: includeArchived }))),
  );
  if (!visible) return null;
  // This is the Workspace the rest of the request works in (actions reach their Workspace through the project they act on).
  await setRequestWorkspace(ws.id);
  return { project: row.project, workspace: ws, isFavorite: row.isFavorite ?? false, viewPrefs: parseViewPrefs(row.viewPrefs) };
});

/** Archived projects the member can see, newest archived first: what the All projects page offers to restore. */
export async function listArchivedProjects(ws: WorkspaceContext) {
  const rows = await db
    .select({ uuid: projects.uuid, name: projects.name, key: projects.key, archivedAt: projects.archivedAt })
    .from(projects)
    .where(and(visibleProjects(ws, { archived: true }), isNotNull(projects.archivedAt)))
    .orderBy(desc(projects.archivedAt), asc(projects.id));
  return rows.map((r) => ({ uuid: r.uuid, name: r.name, key: r.key, archivedAt: r.archivedAt!.toISOString() }));
}

/** Id, name and key of every project the member can see: what quick-add needs to resolve `#project`. */
export const listProjectOptions = cache(async (ws: WorkspaceContext) => {
  return db
    .select({ uuid: projects.uuid, name: projects.name, key: projects.key })
    .from(projects)
    .where(visibleProjects(ws))
    .orderBy(asc(sql`lower(${projects.name})`), asc(projects.id));
});

/** The Workspace's members, for avatar stacks and quick-add's `+person`. */
export const listWorkspaceMembers = cache(async (ws: WorkspaceContext) => {
  return db
    .select({ uuid: workspaceMembers.uuid, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, ws.id), isNull(workspaceMembers.removedAt)))
    .orderBy(asc(workspaceMembers.joinedAt), asc(workspaceMembers.id));
});

/** Remembers one member's filters, grouping and display choices for a project. */
export async function saveViewPrefs(ws: WorkspaceContext, projectId: number, viewPrefs: ViewPrefs) {
  await db
    .insert(projectUserState)
    .values({ workspaceId: ws.id, workspaceMemberId: ws.memberId, projectId, viewPrefs })
    .onConflictDoUpdate({
      target: [projectUserState.workspaceMemberId, projectUserState.projectId],
      set: { viewPrefs },
    });
}

/** Marks a project as a favorite (or not) for one member. */
export async function setProjectFavorite(ws: WorkspaceContext, projectId: number, isFavorite: boolean) {
  await db
    .insert(projectUserState)
    .values({ workspaceId: ws.id, workspaceMemberId: ws.memberId, projectId, isFavorite })
    .onConflictDoUpdate({
      target: [projectUserState.workspaceMemberId, projectUserState.projectId],
      set: { isFavorite },
    });
}
