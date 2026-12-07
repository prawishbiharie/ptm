import { LabelsManager } from "@/features/labels/labels-manager";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { listLabelsWithUsage } from "@/server/labels/labels";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Labels · PTM" };

export default async function Labels() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const labels = await listLabelsWithUsage(workspace);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-5 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="text-xl font-medium text-fg">Labels</h1>
      </div>
      <LabelsManager labels={labels} canEdit={workspace.role !== "guest"} />
    </div>
  );
}
