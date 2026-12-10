import { TrashView } from "@/features/trash/trash-view";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { canDeleteProject, canEditProject } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listTrashedProjects, listTrashedTasks } from "@/server/trash/trash";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Trash · PTM" };

export default async function Trash() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const [tasks, projects] = await Promise.all([listTrashedTasks(workspace), listTrashedProjects(workspace)]);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-5 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="text-xl font-medium text-fg">Trash</h1>
      </div>
      <p className="-mt-3 mb-5 text-[13px] text-fg-3">Deleted tasks and projects stay here for 30 days. After that they are erased for good.</p>
      <TrashView tasks={tasks} projects={projects} canEdit={canEditProject(workspace.role)} canRestoreProjects={canDeleteProject(workspace.role)} />
    </div>
  );
}
