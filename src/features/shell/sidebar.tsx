import { ChevronRight, SquareCheckBig } from "lucide-react";
import { ProjectIcon } from "@/components/ui/project-icon";
import { canEditWorkspace } from "@/lib/roles";
import type { CurrentUser } from "@/server/auth/session";
import { getSidebarProjects } from "@/server/projects/queries";
import { countUnread, listNotifications } from "@/server/notifications/notifications";
import { listMyTaskDueCounts } from "@/server/tasks/my-tasks";
import { getToday } from "@/server/time/today";
import { listUserWorkspaces, type WorkspaceContext } from "@/server/workspaces/context";
import { getOnboarding } from "@/server/onboarding/onboarding";
import { countRecentlyDeleted } from "@/server/workspaces/delete-workspace";
import { NotificationsBell } from "@/features/notifications/notifications-bell";
import { NewProjectIconButton } from "@/features/projects/new-project";
import { MyTasksCount } from "@/features/tasks/my-tasks-count";
import { SearchButton } from "@/features/search/command-palette";
import { getFeedbackHref } from "@/server/legal";
import { AccountMenu } from "./account-menu";
import { WelcomeChecklist } from "./welcome-checklist";
import { NavLink } from "./nav-link";
import { SidebarFrame } from "./drawer";
import { CloseMenuButton } from "./sidebar-toggle";
import { WorkspaceMenu } from "./workspace-menu";

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 flex h-6 items-center px-2.5 text-xs text-fg-3">{children}</div>;
}

/** The left sidebar: Workspace switcher, My Tasks, Favorites, Recent, All projects, account. */
export async function Sidebar({ user, workspace, newTask }: { user: CurrentUser; workspace: WorkspaceContext; newTask: React.ReactNode }) {
  // The browser's own date takes over right after the first paint (see useToday).
  const serverToday = await getToday();
  const [{ favorites, recent, total }, workspaces, dueCounts, notifications, unread, recentlyDeleted, onboarding] = await Promise.all([
    getSidebarProjects(workspace),
    listUserWorkspaces(user.id),
    listMyTaskDueCounts(workspace, serverToday),
    listNotifications(workspace),
    countUnread(workspace),
    countRecentlyDeleted(user.id),
    getOnboarding(user, workspace),
  ]);

  return (
    <SidebarFrame>
      <div className="flex items-center gap-1.5">
        <WorkspaceMenu
          current={{ uuid: workspace.uuid, name: workspace.name }}
          all={workspaces.map((w) => ({ uuid: w.uuid, name: w.name }))}
          canEdit={canEditWorkspace(workspace.role)}
          recentlyDeleted={recentlyDeleted}
        />
        <span className="max-md:hidden">
          <SearchButton />
        </span>
        <NotificationsBell workspaceUuid={workspace.uuid} items={notifications} unread={unread} />
        <CloseMenuButton />
      </div>

      <div className="mt-3">{newTask}</div>

      <nav aria-label="Projects" className="mt-4 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        <NavLink href="/my-tasks">
          <SquareCheckBig size={16} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
          <span className="flex-1">My Tasks</span>
          <MyTasksCount dueCounts={dueCounts} serverToday={serverToday} />
        </NavLink>

        {favorites.length > 0 && (
          <>
            <GroupLabel>Favorites</GroupLabel>
            {favorites.map((project) => (
              <NavLink key={project.uuid} href={`/projects/${project.uuid}`}>
                <ProjectIcon id={project.uuid} name={project.name} size={18} />
                <span className="truncate">{project.name}</span>
              </NavLink>
            ))}
          </>
        )}

        {recent.length > 0 && (
          <>
            <div className="mt-4 border-t border-line pt-2">
              <div className="flex h-6 items-center px-2.5 text-xs text-fg-3">Recent</div>
            </div>
            {recent.map((project) => (
              <NavLink key={project.uuid} href={`/projects/${project.uuid}`}>
                <ProjectIcon id={project.uuid} name={project.name} size={18} />
                <span className="truncate">{project.name}</span>
              </NavLink>
            ))}
          </>
        )}
        <div className={recent.length > 0 ? "flex items-center gap-0.5" : "mt-4 flex items-center gap-0.5"}>
          <NavLink href="/projects" className="min-w-0 flex-1 text-fg-3">
            <ChevronRight size={14} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
            <span className="flex-1">All projects</span>
            <span className="text-xs">{total}</span>
          </NavLink>
          <NewProjectIconButton className="inline-flex size-7 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg" />
        </div>
      </nav>

      {onboarding && <WelcomeChecklist progress={onboarding} />}

      <div className="mt-2 border-t border-line pt-2">
        <AccountMenu user={{ uuid: user.uuid, name: user.name }} feedbackHref={getFeedbackHref()} />
      </div>
    </SidebarFrame>
  );
}
