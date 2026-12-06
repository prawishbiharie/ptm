import { Suspense } from "react";
import { InviteButton } from "@/features/members/invite-dialog";
import { MembersList } from "@/features/members/members-list";
import { AppShell } from "@/features/shell/app-shell";
import { ShowSidebarButton } from "@/features/shell/sidebar-toggle";
import { canManageMembers, rolesAssignableBy } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { listPendingInvitations } from "@/server/workspaces/invitations";
import { listMembers } from "@/server/workspaces/members";

export const metadata = { title: "Members · PTM" };

async function Members() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const manage = canManageMembers(workspace.role);
  const [members, invitations] = await Promise.all([listMembers(workspace), manage ? listPendingInvitations(workspace) : []]);

  return (
    <AppShell user={user} workspace={workspace}>
      <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
        <div className="mb-5 flex items-center gap-3">
          <ShowSidebarButton className="-ml-2" />
          <h1 className="text-xl font-medium text-fg">Members</h1>
          {manage && (
            <div className="ml-auto">
              <InviteButton roles={rolesAssignableBy(workspace.role)} />
            </div>
          )}
        </div>
        <MembersList members={members} invitations={invitations} currentMemberUuid={workspace.memberUuid} myRole={workspace.role} />
      </div>
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Members />
    </Suspense>
  );
}
