import Link from "next/link";
import { RestoreWorkspaceButton } from "@/features/shell/restore-workspace-button";
import { requireUser } from "@/server/auth/session";
import { RESTORE_WINDOW_DAYS, listRecentlyDeleted } from "@/server/workspaces/delete-workspace";
import { PageTitle } from "@/features/shell/page-title";
import { ArchiveRestore } from "lucide-react";

export const metadata = { title: "Recently deleted Workspaces · PTM" };

const deletedOn = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/** Workspaces the person owned and deleted in the last 30 days, each with a Restore button. */
export default async function RecentlyDeleted() {
  const user = await requireUser();
  const deleted = await listRecentlyDeleted(user.id);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={ArchiveRestore} className="mb-2">Recently deleted Workspaces</PageTitle>
      <p className="mb-6 mt-0 max-w-xl text-[13px] text-fg-3">
        A Workspace you delete can be restored for {RESTORE_WINDOW_DAYS} days, with everything in it and everyone who was in it. After that it is erased for good. Deleted tasks and projects are in the{" "}
        <Link href="/trash" className="text-accent-text hover:underline">
          Trash
        </Link>
        .
      </p>
      {deleted.length === 0 ? (
        <p className="text-[13px] text-fg-2">No Workspaces were deleted in the last {RESTORE_WINDOW_DAYS} days.</p>
      ) : (
        <ul className="m-0 flex max-w-xl list-none flex-col divide-y divide-line rounded-dialog border border-line bg-s1 p-0">
          {deleted.map((workspace) => (
            <li key={workspace.uuid} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-fg">{workspace.name}</div>
                <div className="text-xs text-fg-3">
                  Deleted {deletedOn(workspace.deletedAt)} · {workspace.daysLeft === 1 ? "1 day" : `${workspace.daysLeft} days`} left to restore
                </div>
              </div>
              <RestoreWorkspaceButton uuid={workspace.uuid} name={workspace.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
