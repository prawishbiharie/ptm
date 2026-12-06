import { Suspense } from "react";
import { NewProjectButton } from "@/features/projects/new-project";
import { ProjectsTable } from "@/features/projects/projects-table";
import { AppShell } from "@/features/shell/app-shell";
import { ShowSidebarButton } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { listProjects } from "@/server/projects/queries";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "All projects · PTM" };

async function AllProjects() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const projects = await listProjects(workspace);

  return (
    <AppShell user={user} workspace={workspace}>
      <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
        <div className="flex items-center gap-3">
          <ShowSidebarButton className="-ml-2" />
          <h1 className="text-xl font-medium text-fg">All projects</h1>
          <div className="ml-auto">
            <NewProjectButton />
          </div>
        </div>
        <ProjectsTable projects={projects} />
      </div>
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <AllProjects />
    </Suspense>
  );
}
