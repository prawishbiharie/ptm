import { InviteButton } from "@/features/members/invite-dialog";
import { MembersList } from "@/features/members/members-list";
import { canManageMembers, rolesAssignableBy } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { listPendingInvitations } from "@/server/workspaces/invitations";
import { listMembers } from "@/server/workspaces/members";
import { PageTitle } from "@/features/shell/page-title";
import { Users } from "lucide-react";

export const metadata = { title: "Members · PTM" };

export default async function Members() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const manage = canManageMembers(workspace.role);
  const [members, invitations] = await Promise.all([listMembers(workspace), manage ? listPendingInvitations(workspace) : []]);

  return (
    <>
      <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
        <PageTitle icon={Users} actions={manage ? <InviteButton roles={rolesAssignableBy(workspace.role)} /> : undefined}>
          Members
        </PageTitle>
        <MembersList members={members} invitations={invitations} currentMemberUuid={workspace.memberUuid} myRole={workspace.role} />
      </div>
    </>
  );
}
