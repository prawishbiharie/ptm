import Link from "next/link";
import { WorkspaceNameForm } from "@/features/settings/workspace-name-form";
import { canEditWorkspace, roleLabel } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { getWorkspaceOverview } from "@/server/workspaces/settings";

/** "December 6, 2026" from an ISO timestamp (the UTC day, so the server and browser agree). */
const created = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export const metadata = { title: "Workspace settings · PTM" };

export default async function Settings() {
  const workspace = await getActiveWorkspace(await requireUser());
  const overview = await getWorkspaceOverview(workspace);

  return (
    <>
      <WorkspaceNameForm name={workspace.name} canEdit={canEditWorkspace(workspace.role)} />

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
    </>
  );
}
