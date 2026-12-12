import Link from "next/link";
import { TrashView } from "@/features/trash/trash-view";
import { canDeleteProject, canEditProject } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listTrashedProjects, listTrashedTasks } from "@/server/trash/trash";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Trash2 } from "lucide-react";

export const metadata = { title: "Trash · PTM" };

export default async function Trash() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const [tasks, projects] = await Promise.all([listTrashedTasks(workspace), listTrashedProjects(workspace)]);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={Trash2}>Trash</PageTitle>
      <p className="-mt-3 mb-5 text-[13px] text-fg-3">
        Deleted tasks and projects stay here for 30 days. After that they are erased for good. Deleted a whole Workspace? It is under{" "}
        <Link href="/recently-deleted" className="text-accent-text hover:underline">
          Recently deleted Workspaces
        </Link>
        .
      </p>
      <TrashView tasks={tasks} projects={projects} canEdit={canEditProject(workspace.role)} canRestoreProjects={canDeleteProject(workspace.role)} />
    </div>
  );
}
