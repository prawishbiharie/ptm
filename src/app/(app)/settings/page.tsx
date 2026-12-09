import Link from "next/link";
import { DeleteWorkspaceSection } from "@/features/settings/delete-workspace-section";
import { EmailSettingsForm } from "@/features/settings/email-settings-form";
import { ExportSection } from "@/features/settings/export-section";
import { WorkspaceActivity } from "@/features/settings/workspace-activity";
import { WorkspaceNameForm } from "@/features/settings/workspace-name-form";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { canEditWorkspace, roleLabel } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getEmailSettings } from "@/server/email/settings";
import { listWorkspaceActivity } from "@/server/activity/log";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { getWorkspaceOverview } from "@/server/workspaces/settings";

/** "December 6, 2026" from an ISO timestamp (the UTC day, so the server and browser agree). */
const created = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export const metadata = { title: "Workspace settings · PTM" };

export default async function Settings() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const canEdit = canEditWorkspace(workspace.role);
  // The history names people and invited email addresses, so only the people who manage them see it.
  const [overview, activity, emailSettings] = await Promise.all([
    getWorkspaceOverview(workspace),
    canEdit ? listWorkspaceActivity(workspace) : null,
    canEdit ? getEmailSettings(workspace) : null,
  ]);

  return (
    <>
      <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
        <div className="mb-6 flex items-center gap-3">
          <SidebarToggle className="-ml-2" />
          <h1 className="text-xl font-medium text-fg">Workspace settings</h1>
        </div>
        <WorkspaceNameForm name={workspace.name} canEdit={canEdit} />

        <section aria-labelledby="workspace-overview" className="mt-8 max-w-xl border-t border-line pt-5">
          <h2 id="workspace-overview" className="m-0 text-[13px] font-medium text-fg">
            Overview
          </h2>
          <dl className="m-0 mt-3 grid grid-cols-[8rem_1fr] gap-y-2 text-[13px]">
            <dt className="text-fg-3">Created</dt>
            <dd className="m-0 text-fg-2">{created(overview.createdAt)}</dd>
            <dt className="text-fg-3">Members</dt>
            <dd className="m-0 text-fg-2">
              {overview.memberCount}
              <span aria-hidden="true" className="text-fg-3">
                {" · "}
              </span>
              <Link href="/members" className="touch-target text-accent-text hover:underline">
                View members
              </Link>
            </dd>
            <dt className="text-fg-3">Your role</dt>
            <dd className="m-0 text-fg-2">{roleLabel[workspace.role]}</dd>
          </dl>
        </section>

        {canEdit && <EmailSettingsForm saved={emailSettings} myEmail={user.email} />}

        {canEdit && <ExportSection />}

        {activity && <WorkspaceActivity activity={activity} />}

        {workspace.role === "owner" && <DeleteWorkspaceSection name={workspace.name} memberCount={overview.memberCount} />}
      </div>
    </>
  );
}
