import { SquareCheckBig } from "lucide-react";
import { MyTasks } from "@/features/tasks/my-tasks";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { listMyTasks } from "@/server/tasks/my-tasks";
import { getToday } from "@/server/time/today";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "My Tasks · PTM" };

export default async function MyTasksPage() {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const tasks = await listMyTasks(workspace);
  // The browser's own date takes over right after the first paint (see useToday).
  const serverToday = await getToday();

  return (
    <>
      <header className="flex flex-none items-center gap-3 px-8 pt-6 @max-[600px]:px-5">
        <SidebarToggle className="-ml-2" />
        <SquareCheckBig size={20} strokeWidth={1.75} className="text-fg-2" aria-hidden="true" />
        <h1 className="text-xl font-medium text-fg">My Tasks</h1>
      </header>
      <MyTasks tasks={tasks} serverToday={serverToday} />
    </>
  );
}
