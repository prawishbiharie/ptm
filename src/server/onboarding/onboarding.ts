import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import type { CurrentUser } from "@/server/auth/session";
import type { WorkspaceContext } from "@/server/workspaces/context";

/** Which of the welcome checklist's steps are done in this Workspace. */
export type OnboardingProgress = { task: boolean; project: boolean; invite: boolean };

/**
 * The welcome checklist for the sidebar, or null when it should not show: the person is not the Workspace's Owner
 * (people who join by invitation get no checklist), they closed it, or all three steps are done.
 *
 * Done-ness is read from the data and counts things that were later deleted (the rows stay in the Trash), so a step
 * never un-ticks itself. The invitation step is also done when someone else is already a member.
 */
export async function getOnboarding(user: CurrentUser, ws: WorkspaceContext): Promise<OnboardingProgress | null> {
  if (ws.role !== "owner") return null;
  const result = await db.execute<{ open: boolean; task: boolean; project: boolean; invite: boolean }>(sql`
    select
      ${users.onboardingDismissedAt} is null as open,
      exists (select 1 from tasks where workspace_id = ${ws.id}) as task,
      (select count(*) from projects where workspace_id = ${ws.id}) > 1 as project,
      (exists (select 1 from invitations where workspace_id = ${ws.id})
        or (select count(*) from workspace_members where workspace_id = ${ws.id}) > 1) as invite
    from users where id = ${user.id}
  `);
  const row = result.rows[0];
  if (!row?.open) return null;
  if (row.task && row.project && row.invite) return null;
  return { task: row.task, project: row.project, invite: row.invite };
}

/** Closes the welcome checklist for good. */
export async function dismissOnboarding(user: CurrentUser) {
  await db.update(users).set({ onboardingDismissedAt: new Date() }).where(eq(users.id, user.id));
}
