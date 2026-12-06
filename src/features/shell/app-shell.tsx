import { NewProjectProvider } from "@/features/projects/new-project";
import { NewTaskButton, QuickAddProvider } from "@/features/tasks/quick-add";
import type { CurrentUser } from "@/server/auth/session";
import { listProjectOptions, listWorkspaceMembers } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";
import { Sidebar } from "./sidebar";
import { ShellShortcuts } from "./sidebar-toggle";

/**
 * The frame around every signed-in page: sidebar on the left, the page on the right, and the
 * quick-add box (opened with `C`) and the New project dialog. Pass `projectUuid` on a project page so new tasks go there.
 */
export async function AppShell({
  user,
  workspace,
  projectUuid = null,
  children,
}: {
  user: CurrentUser;
  workspace: WorkspaceContext;
  projectUuid?: string | null;
  children: React.ReactNode;
}) {
  const [projects, members] = await Promise.all([listProjectOptions(workspace), listWorkspaceMembers(workspace)]);

  return (
    <QuickAddProvider
      projects={projects}
      people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
      defaultProjectUuid={projectUuid}
    >
      <NewProjectProvider workspaceUuid={workspace.uuid} takenKeys={projects.map((p) => p.key)}>
        <div className="flex h-screen w-screen overflow-hidden bg-s1 text-fg">
          <Sidebar user={user} workspace={workspace} newTask={<NewTaskButton />} />
          <main className="@container flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
          <ShellShortcuts />
        </div>
      </NewProjectProvider>
    </QuickAddProvider>
  );
}
