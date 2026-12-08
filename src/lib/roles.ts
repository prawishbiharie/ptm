export const workspaceRoles = ["owner", "admin", "member", "guest"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export const roleLabel: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };

/** Owners and Admins manage people (docs/permissions.md). */
export function canManageMembers(role: WorkspaceRole) {
  return role === "owner" || role === "admin";
}

/** Owners and Admins may change the Workspace's name and settings (docs/permissions.md). */
export function canEditWorkspace(role: WorkspaceRole) {
  return role === "owner" || role === "admin";
}

/** Owners, Admins and Members change a project's name, key, statuses and archive it (docs/permissions.md). Guests never do. */
export function canEditProject(role: WorkspaceRole) {
  return role !== "guest";
}

/** Only Owners and Admins delete a project (docs/permissions.md). */
export function canDeleteProject(role: WorkspaceRole) {
  return role === "owner" || role === "admin";
}

/** The longest Workspace name, in characters. */
export const MAX_WORKSPACE_NAME_LENGTH = 80;

/** The roles `actor` may hand out, by inviting or by changing someone's role. Guests arrive in v2. */
export function rolesAssignableBy(actor: WorkspaceRole): WorkspaceRole[] {
  if (actor === "owner") return ["admin", "member"];
  if (actor === "admin") return ["member"];
  return [];
}

/**
 * Whether `actor` may change or remove a member who has `target` role. Nobody changes an Owner here
 * (ownership transfer is a separate step); an Admin only manages Members and Guests.
 */
export function canChangeMember(actor: WorkspaceRole, target: WorkspaceRole) {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && (target === "member" || target === "guest");
}
