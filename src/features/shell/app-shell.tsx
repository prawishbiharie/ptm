import { NewProjectProvider } from "@/features/projects/new-project";
import { CommandPaletteProvider } from "@/features/search/command-palette";
import { NewTaskButton, QuickAddProvider } from "@/features/tasks/quick-add";
import type { CurrentUser } from "@/server/auth/session";
import { getSidebarProjects, listProjectOptions, listWorkspaceMembers } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";
import { BottomBar } from "./bottom-bar";
import { Sidebar } from "./sidebar";
import { ShellShortcuts } from "./sidebar-toggle";

/**
 * The frame around every signed-in page: sidebar on the left (a drawer on phones), the page on the right, a bottom bar on phones, and the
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
  const [projects, members, sidebarProjects] = await Promise.all([
    listProjectOptions(workspace),
    listWorkspaceMembers(workspace),
    getSidebarProjects(workspace),
  ]);
  // The palette offers the projects the sidebar leads with: favorites first, then recent ones.
  const recentProjects = [...sidebarProjects.favorites, ...sidebarProjects.recent].slice(0, 5);

  return (
    <QuickAddProvider
      projects={projects}
      people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
      defaultProjectUuid={projectUuid}
    >
      <NewProjectProvider workspaceUuid={workspace.uuid} takenKeys={projects.map((p) => p.key)}>
        <CommandPaletteProvider recentProjects={recentProjects}>
          <div className="flex h-dvh w-screen flex-col overflow-hidden bg-s1 text-fg">
            <div className="flex min-h-0 flex-1">
              <Sidebar user={user} workspace={workspace} newTask={<NewTaskButton />} />
              <main className="@container flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
            </div>
            <BottomBar />
            <ShellShortcuts />
          </div>
        </CommandPaletteProvider>
      </NewProjectProvider>
    </QuickAddProvider>
  );
}
