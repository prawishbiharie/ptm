import Link from "next/link";
import { notFound } from "next/navigation";
import { LayoutTemplate } from "lucide-react";
import { PageTitle } from "@/features/shell/page-title";
import { TemplateActions } from "@/features/templates/template-actions";
import { TemplateEditor } from "@/features/templates/template-editor";
import { TemplatePreview } from "@/features/templates/template-preview";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getTemplate } from "@/server/projects/templates";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Template · PTM" };

/** One template: Owners and Admins edit a saved one here; a standard one (and anyone who cannot edit) sees it read-only. */
export default async function TemplatePage({ params }: { params: Promise<{ templateId: string }> }) {
  const { templateId } = await params;
  const workspace = await getActiveWorkspace(await requireUser());
  const template = await getTemplate(workspace, decodeURIComponent(templateId));
  if (!template) notFound();
  const canEdit = canEditWorkspace(workspace.role);
  const editable = canEdit && !template.builtIn;

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={LayoutTemplate}>{editable ? "Edit template" : template.name}</PageTitle>
      {/* Under the title, so four buttons wrap on a phone instead of running off the screen. */}
      <div className="-mt-2 mb-5 flex flex-wrap items-center gap-2">
        <Link href="/templates" className="touch-target mr-auto text-[13px] text-accent-text hover:underline">
          All templates
        </Link>
        <TemplateActions uuid={template.uuid} name={template.name} builtIn={template.builtIn} canEdit={canEdit} canUse={workspace.role !== "guest"} />
      </div>
      {editable ? (
        <TemplateEditor key={template.uuid} template={{ uuid: template.uuid, name: template.name, description: template.description, updatedAt: template.updatedAt, snapshot: template.snapshot }} />
      ) : (
        <>
          {template.description && <p className="-mt-2 mb-2 max-w-2xl text-[13px] text-fg-2">{template.description}</p>}
          <TemplatePreview
            snapshot={template.snapshot}
            note={template.builtIn ? (canEdit ? "This one comes with PTM and cannot be changed. Duplicate it to make your own version." : "This one comes with PTM.") : undefined}
          />
        </>
      )}
    </div>
  );
}
