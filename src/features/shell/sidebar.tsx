import { CalendarDays, Folder, LayoutTemplate, SquareCheckBig } from "lucide-react";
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
import { SidebarProjectList } from "./sidebar-projects";
import { SidebarFrame } from "./drawer";
import { CloseMenuButton } from "./sidebar-toggle";
import { WorkspaceMenu } from "./workspace-menu";

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 flex h-6 items-center px-2.5 text-xs text-fg-3">{children}</div>;
}

/** The left sidebar: Workspace switcher, My Tasks, Favorites, Projects (in the member's own order), All projects, account. */
export async function Sidebar({ user, workspace, newTask }: { user: CurrentUser; workspace: WorkspaceContext; newTask: React.ReactNode }) {
  // The browser's own date takes over right after the first paint (see useToday).
  const serverToday = await getToday();
  const [{ favorites, others, total }, workspaces, dueCounts, notifications, unread, recentlyDeleted, onboarding] = await Promise.all([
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

      <nav aria-label="Projects" className="mt-4 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [&>*]:shrink-0">
        <NavLink href="/my-tasks">
          <SquareCheckBig size={16} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
          <span className="flex-1">My Tasks</span>
          <MyTasksCount dueCounts={dueCounts} serverToday={serverToday} />
        </NavLink>
        <NavLink href="/calendar">
          <CalendarDays size={16} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
          <span className="flex-1">Calendar</span>
        </NavLink>
        <NavLink href="/templates" prefix>
          <LayoutTemplate size={16} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
          <span className="flex-1">Templates</span>
        </NavLink>

        {favorites.length > 0 && (
          <>
            <GroupLabel>Favorites</GroupLabel>
            <SidebarProjectList label="Favorites" items={favorites.map((p) => ({ uuid: p.uuid, name: p.name }))} />
          </>
        )}

        {others.length > 0 && (
          <>
            <GroupLabel>Projects</GroupLabel>
            <SidebarProjectList label="Projects" items={others.map((p) => ({ uuid: p.uuid, name: p.name }))} />
          </>
        )}
        <div className="mt-4 flex items-center gap-0.5">
          <NavLink href="/projects" className="min-w-0 flex-1 text-fg-3">
            <Folder size={14} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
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
