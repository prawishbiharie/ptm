import { notFound } from "next/navigation";
import { DeleteWorkspaceSection } from "@/features/settings/delete-workspace-section";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { getWorkspaceOverview } from "@/server/workspaces/settings";

export const metadata = { title: "Delete Workspace · Workspace settings · PTM" };

export default async function SettingsDelete() {
  const workspace = await getActiveWorkspace(await requireUser());
  if (workspace.role !== "owner") notFound();
  const overview = await getWorkspaceOverview(workspace);
  return <DeleteWorkspaceSection name={workspace.name} memberCount={overview.memberCount} />;
}
