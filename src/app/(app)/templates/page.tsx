import { LayoutTemplate } from "lucide-react";
import { NewTemplateButton } from "@/features/templates/new-template";
import { TemplateGallery } from "@/features/templates/template-gallery";
import { PageTitle } from "@/features/shell/page-title";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listProjectOptions } from "@/server/projects/queries";
import { listTemplates } from "@/server/projects/templates";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Templates · PTM" };

/** Templates: starting points for new projects. Everyone browses and uses them; Owners and Admins create and edit. */
export default async function TemplatesPage() {
  const workspace = await getActiveWorkspace(await requireUser());
  const [templates, projects] = await Promise.all([listTemplates(workspace), canEditWorkspace(workspace.role) ? listProjectOptions(workspace) : Promise.resolve([])]);
  const canEdit = canEditWorkspace(workspace.role);
  const ownOnes = templates.filter((t) => !t.builtIn);
  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle
        icon={LayoutTemplate}
        actions={canEdit ? <NewTemplateButton templates={templates.map((t) => ({ uuid: t.uuid, name: t.name, builtIn: t.builtIn }))} projects={projects} /> : undefined}
      >
        Templates
      </PageTitle>
      <p className="-mt-2 mb-6 max-w-2xl text-[13px] text-fg-3">
        A template is a ready-made project: its statuses, sections, phases and tasks. Pick one when you create a project, and its dates count from the day you choose.
      </p>
      <TemplateGallery own={ownOnes} standard={templates.filter((t) => t.builtIn)} canEdit={canEdit} canUse={workspace.role !== "guest"} />
    </div>
  );
}
