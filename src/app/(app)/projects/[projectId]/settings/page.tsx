import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ProjectDangerZone } from "@/features/projects/project-danger-zone";
import { ProjectCopySection } from "@/features/projects/project-copy";
import { ProjectDetailsForm } from "@/features/projects/project-details-form";
import { StatusManager } from "@/features/projects/status-manager";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { canDeleteProject, canEditProject, canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser, listProjectOptions } from "@/server/projects/queries";
import { getProjectSettings } from "@/server/projects/settings";
import { getActiveWorkspace } from "@/server/workspaces/context";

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

  const settings = await getProjectSettings(found.workspace, found.project.id);
  const archived = settings.archivedAt !== null;
  const takenKeys = (await listProjectOptions(found.workspace)).map((p) => p.key);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-6 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="min-w-0 truncate text-xl font-medium text-fg">{found.project.name} settings</h1>
        <Link
          href={archived ? "/projects" : `/projects/${found.project.uuid}`}
          className="touch-target ml-auto flex-none text-[13px] text-accent-text hover:underline"
        >
          {archived ? "All projects" : "Back to project"}
        </Link>
      </div>
      {archived && (
        <p role="status" className="mb-6 max-w-xl rounded-card border border-line bg-s1 px-4 py-3 text-[13px] text-fg-2">
          This project is archived. It is out of the sidebar, lists, My Tasks and search until you restore it (at the bottom of this page).
        </p>
      )}

      <ProjectDetailsForm
        projectUuid={found.project.uuid}
        name={found.project.name}
        projectKey={found.project.key}
        description={found.project.description ?? ""}
        oldKeys={settings.oldKeys}
        canEdit
      />

      <section aria-labelledby="project-statuses" className="mt-8 max-w-2xl border-t border-line pt-5">
        <h2 id="project-statuses" className="m-0 text-[13px] font-medium text-fg">
          Statuses
        </h2>
        <p className="mb-3 mt-1 text-[13px] text-fg-3">The steps a task moves through here, in order. Each belongs to a category that decides what counts as open or done.</p>
        <StatusManager projectUuid={found.project.uuid} statuses={settings.statuses} canEdit />
      </section>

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
