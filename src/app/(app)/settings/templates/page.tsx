import { TemplatesSection } from "@/features/settings/templates-section";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listTemplates } from "@/server/projects/templates";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Templates · Workspace settings · PTM" };

export default async function SettingsTemplates() {
  const workspace = await getActiveWorkspace(await requireUser());
  const templates = await listTemplates(workspace);
  return <TemplatesSection templates={templates} canEdit={canEditWorkspace(workspace.role)} />;
}
