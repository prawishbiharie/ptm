import { LabelsManager } from "@/features/labels/labels-manager";
import { requireUser } from "@/server/auth/session";
import { listLabelsWithUsage } from "@/server/labels/labels";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Tag } from "lucide-react";

export const metadata = { title: "Labels · PTM" };

export default async function Labels() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const labels = await listLabelsWithUsage(workspace);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={Tag}>Labels</PageTitle>
      <LabelsManager labels={labels} canEdit={workspace.role !== "guest"} />
    </div>
  );
}
