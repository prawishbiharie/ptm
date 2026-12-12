import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { SettingsSection } from "@/features/settings/settings-section";
import { ProjectDangerZone } from "@/features/projects/project-danger-zone";
import { ProjectCopySection } from "@/features/projects/project-copy";
import { ProjectDetailsForm } from "@/features/projects/project-details-form";
import { StatusManager } from "@/features/projects/status-manager";
import { SectionsManager } from "@/features/sections/sections-manager";
import { listSections } from "@/server/sections/sections";
import { canDeleteProject, canEditProject, canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser, listProjectOptions } from "@/server/projects/queries";
import { getProjectSettings } from "@/server/projects/settings";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Settings } from "lucide-react";

export const metadata = { title: "Project settings · PTM" };

export default async function ProjectSettingsPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const parsed = z.uuid().safeParse(projectId);
  if (!parsed.success) notFound();

  const user = await requireUser();
  // Archived projects open here too, so they can be restored.
  const found = await findProjectForUser(user, parsed.data, true);
  if (!found) notFound();
  // Guests only read projects; settings are for the people who edit them.
  if (!canEditProject(found.workspace.role)) notFound();
  // The sidebar belongs to the Workspace being worked in: switch to this project's first, as the project page does.
  if (found.workspace.uuid !== (await getActiveWorkspace(user)).uuid) {
    redirect(`/workspace/switch?to=${found.workspace.uuid}&next=${encodeURIComponent(`/projects/${found.project.uuid}/settings`)}`);
  }

  const [settings, sections] = await Promise.all([getProjectSettings(found.workspace, found.project.id), listSections(found.workspace, found.project.id)]);
  const archived = settings.archivedAt !== null;
  const takenKeys = (await listProjectOptions(found.workspace)).map((p) => p.key);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle
        icon={Settings}
        actions={
          <Link href={archived ? "/projects" : `/projects/${found.project.uuid}`} className="touch-target text-[13px] text-accent-text hover:underline">
            {archived ? "All projects" : "Back to project"}
          </Link>
        }
      >
        {found.project.name} settings
      </PageTitle>
      {archived && (
        <p role="status" className="mb-6 rounded-card border border-line bg-s1 px-4 py-3 text-[13px] text-fg-2">
          This project is archived. It is out of the sidebar, lists, My Tasks and search until you restore it (at the bottom of this page).
        </p>
      )}

      <SettingsSection first id="project-details" title="Details" description="The name, the key tasks are numbered with, and what the project is for.">
        <ProjectDetailsForm
          projectUuid={found.project.uuid}
          name={found.project.name}
          projectKey={found.project.key}
          description={found.project.description ?? ""}
          oldKeys={settings.oldKeys}
          canEdit
        />
      </SettingsSection>

      <SettingsSection
        id="project-statuses"
        title="Statuses"
        description="The steps a task moves through here, in order. Each belongs to a category that decides what counts as open or done."
      >
        <StatusManager projectUuid={found.project.uuid} statuses={settings.statuses} canEdit />
      </SettingsSection>

      {!archived && (
        <SettingsSection
          id="project-sections"
          title="Sections"
          description="Named parts of the project, such as Design or Launch. Tasks are grouped by them when Group by is set to Section."
        >
          <SectionsManager projectUuid={found.project.uuid} sections={sections} />
        </SettingsSection>
      )}

      {!archived && (
        <ProjectCopySection projectUuid={found.project.uuid} name={found.project.name} takenKeys={takenKeys} canSaveTemplate={canEditWorkspace(found.workspace.role)} />
      )}

      <ProjectDangerZone
        projectUuid={found.project.uuid}
        name={found.project.name}
        projectKey={found.project.key}
        archived={archived}
        canDelete={canDeleteProject(found.workspace.role)}
      />
    </div>
  );
}
