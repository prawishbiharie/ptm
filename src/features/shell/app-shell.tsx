import { UnreadProvider } from "@/features/notifications/unread";
import { listTemplateOptions } from "@/server/projects/templates";
import { NewProjectProvider } from "@/features/projects/new-project";
import { CommandPaletteProvider } from "@/features/search/command-palette";
import { NewTaskButton, QuickAddProvider } from "@/features/tasks/quick-add";
import { canEditWorkspace } from "@/lib/roles";
import type { CurrentUser } from "@/server/auth/session";
import { listLabels } from "@/server/labels/labels";
import { listWorkspacePhases } from "@/server/phases/phases";
import { listWorkspaceSections } from "@/server/sections/sections";
import { countUnread } from "@/server/notifications/notifications";
import { getSidebarProjects, listProjectOptions, listWorkspaceMembers } from "@/server/projects/queries";
import type { WorkspaceContext } from "@/server/workspaces/context";
import { BottomBar } from "./bottom-bar";
import { EditorPreload } from "./editor-preload";
import { KeyboardPanReset } from "./keyboard-pan-reset";
import { Sidebar } from "./sidebar";
import { NavigationProgress } from "./navigation-progress";
import { ShellRefresher } from "./shell-refresher";
import { ShortcutsProvider } from "./shortcuts";
import { ShellShortcuts } from "./sidebar-toggle";
import { ToastProvider } from "./toast";
import { TimeZoneSync } from "./time-zone-sync";

/**
 * The frame around every signed-in page: sidebar on the left (a drawer on phones), the page on the right, a bottom bar on phones, and the
 * quick-add box (opened with `C`) and the New project dialog. It lives in a shared layout (src/app/(app)/layout.tsx), so it stays
 * mounted while pages change; new tasks go to the project on screen, which the quick-add box reads from the address.
 */
export async function AppShell({
  user,
  workspace,
  children,
}: {
  user: CurrentUser;
  workspace: WorkspaceContext;
  children: React.ReactNode;
}) {
  const [projects, members, sidebarProjects, unread, labels, allSections, allPhases, templates] = await Promise.all([
    listProjectOptions(workspace),
    listWorkspaceMembers(workspace),
    getSidebarProjects(workspace),
    countUnread(workspace),
    listLabels(workspace),
    listWorkspaceSections(workspace),
    listWorkspacePhases(workspace),
    workspace.role === "guest" ? [] : listTemplateOptions(workspace),
  ]);
  const projectUuids = new Set(projects.map((p) => p.uuid));
  // The palette offers the projects the sidebar leads with: favorites first, then the rest in the member's order.
  const recentProjects = [...sidebarProjects.favorites, ...sidebarProjects.others].slice(0, 5);

  return (
    <ToastProvider>
    <QuickAddProvider
      projects={projects}
      people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
      meUuid={workspace.memberUuid}
      labels={labels}
      sections={allSections.filter((s) => projectUuids.has(s.projectUuid))}
      phases={allPhases.filter((s) => projectUuids.has(s.projectUuid))}
    >
      <NewProjectProvider workspaceUuid={workspace.uuid} takenKeys={projects.map((p) => p.key)} templates={templates}>
        <CommandPaletteProvider recentProjects={recentProjects} canEditWorkspace={canEditWorkspace(workspace.role)}>
          <UnreadProvider count={unread}>
            <ShortcutsProvider>
            <div className="flex h-dvh w-screen flex-col overflow-hidden bg-s1 text-fg">
              <div className="flex min-h-0 flex-1">
                <Sidebar user={user} workspace={workspace} newTask={<NewTaskButton />} />
                <main className="@container flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
              </div>
              <BottomBar />
              <ShellShortcuts />
              <KeyboardPanReset />
              <NavigationProgress />
              <EditorPreload />
              <ShellRefresher workspaceUuid={workspace.uuid} />
              <TimeZoneSync stored={user.timeZone} />
            </div>
            </ShortcutsProvider>
          </UnreadProvider>
        </CommandPaletteProvider>
      </NewProjectProvider>
    </QuickAddProvider>
    </ToastProvider>
  );
}
