import Link from "next/link";
import { NewProjectButton } from "@/features/projects/new-project";
import { ProjectsTable } from "@/features/projects/projects-table";
import { canEditProject } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { listArchivedProjects, listProjects } from "@/server/projects/queries";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Folder } from "lucide-react";

export const metadata = { title: "All projects · PTM" };

export default async function AllProjects() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const [projects, archived] = await Promise.all([listProjects(workspace), listArchivedProjects(workspace)]);

  return (
    <>
      <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
        <PageTitle icon={Folder} className="mb-0" actions={<NewProjectButton />}>
          All projects
        </PageTitle>
        <ProjectsTable projects={projects} />
        {archived.length > 0 && (
          <section aria-labelledby="archived-projects" className="mt-10">
            <h2 id="archived-projects" className="m-0 text-[13px] font-medium text-fg">
              Archived
            </h2>
            <ul className="m-0 mt-2 list-none p-0">
              {archived.map((project) => (
                <li key={project.uuid} className="flex h-11 items-center gap-3 border-b border-line text-sm">
                  <span className="min-w-0 truncate text-fg-2">{project.name}</span>
                  <span className="font-mono text-xs text-fg-3">{project.key}</span>
                  {canEditProject(workspace.role) && (
                    <Link href={`/projects/${project.uuid}/settings`} className="ml-auto flex-none text-[13px] text-accent-text hover:underline">
                      Restore or delete
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
