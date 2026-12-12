import { SquareCheckBig } from "lucide-react";
import { MyTasks } from "@/features/tasks/my-tasks";
import { openTaskPanel } from "@/features/tasks/open-task-panel";
import { TaskPanelSlot } from "@/features/tasks/task-panel-slot";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { listMyTasks } from "@/server/tasks/my-tasks";
import { getToday } from "@/server/time/today";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "My Tasks · PTM" };

/**
 * My Tasks. `?task=<uuid>` opens that task in the side panel right here, on this page (not on its project's page),
 * with the same panel the project pages use.
 */
export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ task?: string; plan?: string }> }) {
  const { task: taskParam, plan } = await searchParams;
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const tasks = await listMyTasks(workspace);
  // The browser's own date takes over right after the first paint (see useToday).
  const serverToday = await getToday();
  const { panel, taskUuid } = await openTaskPanel({ user, workspace, taskParam, taskHrefBase: "/my-tasks?task=", closeHref: "/my-tasks", serverToday });

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="@container flex min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="flex flex-none items-center gap-3 px-8 pt-6 @max-[600px]:px-5">
          <SidebarToggle className="-ml-2" />
          <SquareCheckBig size={20} strokeWidth={1.75} className="text-fg-2" aria-hidden="true" />
          <h1 className="text-xl font-medium text-fg">My Tasks</h1>
        </header>
        <MyTasks tasks={tasks} startPlanning={plan === "1"} serverToday={serverToday} selectedTaskUuid={taskUuid} />
      </div>
      <TaskPanelSlot>{panel}</TaskPanelSlot>
    </div>
  );
}
