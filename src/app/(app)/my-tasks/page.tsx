import { SquareCheckBig } from "lucide-react";
import { z } from "zod";
import { MyTasks } from "@/features/tasks/my-tasks";
import { TaskPanel } from "@/features/tasks/task-panel";
import { TaskPanelSlot } from "@/features/tasks/task-panel-slot";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { requireUser } from "@/server/auth/session";
import { listTaskActivity } from "@/server/activity/log";
import { listTaskComments } from "@/server/comments/queries";
import { listLabels } from "@/server/labels/labels";
import { findProjectForUser, listWorkspaceMembers } from "@/server/projects/queries";
import { listSections } from "@/server/sections/sections";
import { findTaskProjectUuid, listMyTasks } from "@/server/tasks/my-tasks";
import { getTaskDescription, listProjectStatuses, listProjectSubtasks, listProjectTasks } from "@/server/tasks/queries";
import { getToday } from "@/server/time/today";
import { getMyDayDate } from "@/server/my-day/my-day";
import { getReminder } from "@/server/reminders/reminders";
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

  const openTaskUuid = z.uuid().safeParse(taskParam);
  const projectUuid = openTaskUuid.success ? await findTaskProjectUuid(workspace, openTaskUuid.data) : null;
  const found = projectUuid ? await findProjectForUser(user, projectUuid) : null;

  let panel: React.ReactNode = null;
  if (found && openTaskUuid.success) {
    const [members, labels, sections, statuses, projectTasks, subtasks, description, comments, activity] = await Promise.all([
      listWorkspaceMembers(found.workspace),
      listLabels(found.workspace),
      listSections(found.workspace, found.project.id),
      listProjectStatuses(found.workspace, found.project.id),
      listProjectTasks(found.workspace, found.project),
      listProjectSubtasks(found.workspace, found.project),
      getTaskDescription(found.workspace, found.project.id, openTaskUuid.data),
      listTaskComments(found.workspace, found.project.id, openTaskUuid.data),
      listTaskActivity(found.workspace, found.project.id, openTaskUuid.data),
    ]);
    const selected = projectTasks.find((t) => t.uuid === openTaskUuid.data) ?? subtasks.find((t) => t.uuid === openTaskUuid.data) ?? null;
    const parent = selected?.parentUuid ? projectTasks.find((t) => t.uuid === selected.parentUuid) : undefined;
    if (selected) {
      panel = (
        <TaskPanelSlot>
        <TaskPanel
          key={selected.uuid}
          projectUuid={found.project.uuid}
          task={selected}
          description={description}
          comments={comments}
          activity={activity}
          currentMemberUuid={found.workspace.memberUuid}
          canModerate={found.workspace.role === "owner" || found.workspace.role === "admin"}
          subtasks={subtasks.filter((t) => t.parentUuid === selected.uuid)}
          parent={parent ? { uuid: parent.uuid, key: parent.key, title: parent.title } : null}
          taskHrefBase="/my-tasks?task="
          statuses={statuses}
          people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
          labels={labels}
          sections={sections}
          serverToday={serverToday}
          myDayDate={await getMyDayDate(workspace, selected.uuid)}
          reminder={await getReminder(workspace, selected.uuid)}
          closeHref="/my-tasks"
        />
        </TaskPanelSlot>
      );
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="flex flex-none items-center gap-3 px-8 pt-6 @max-[600px]:px-5">
          <SidebarToggle className="-ml-2" />
          <SquareCheckBig size={20} strokeWidth={1.75} className="text-fg-2" aria-hidden="true" />
          <h1 className="text-xl font-medium text-fg">My Tasks</h1>
        </header>
        <MyTasks tasks={tasks} startPlanning={plan === "1"} serverToday={serverToday} selectedTaskUuid={panel && openTaskUuid.success ? openTaskUuid.data : null} />
      </div>
      {panel}
    </div>
  );
}
