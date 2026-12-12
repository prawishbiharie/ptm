import { notFound } from "next/navigation";
import { WorkspaceActivity } from "@/features/settings/workspace-activity";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listWorkspaceActivity } from "@/server/activity/log";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Activity · Workspace settings · PTM" };

export default async function SettingsActivity() {
  const workspace = await getActiveWorkspace(await requireUser());
  // The history names people and invited email addresses, so only the people who manage them see it.
  if (!canEditWorkspace(workspace.role)) notFound();
  return <WorkspaceActivity activity={await listWorkspaceActivity(workspace)} />;
}
