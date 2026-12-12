import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { canEditProject, rolesAssignableBy } from "@/lib/roles";
import { EmptyState } from "@/components/ui/empty-state";
import { ProjectHeader } from "@/features/projects/project-header";
import { TaskBoard } from "@/features/tasks/task-board";
import { AddTaskButton } from "@/features/tasks/quick-add";
import { TaskList } from "@/features/tasks/task-list";
import { TaskPanel } from "@/features/tasks/task-panel";
import { TaskPanelSlot } from "@/features/tasks/task-panel-slot";
import { ViewPrefsProvider } from "@/features/projects/view-prefs";
import { requireUser } from "@/server/auth/session";
import { listTaskActivity } from "@/server/activity/log";
import { listTaskComments } from "@/server/comments/queries";
import { listLabels } from "@/server/labels/labels";
import { listPhases } from "@/server/phases/phases";
import { listSections } from "@/server/sections/sections";
import { findProjectForUser, listWorkspaceMembers } from "@/server/projects/queries";
import { getMyDayDate } from "@/server/my-day/my-day";
import { getReminder } from "@/server/reminders/reminders";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { getToday } from "@/server/time/today";
import { getTaskDescription, listProjectStatuses, listProjectSubtasks, listProjectTasks } from "@/server/tasks/queries";

const openTask = (value: string | undefined) => z.uuid().safeParse(value).success;

/** The tab title names the project. `findProjectForUser` is cached per request, so this adds no query. */
export async function generateMetadata({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const parsed = z.uuid().safeParse(projectId);
  if (!parsed.success) return { title: "PTM" };
  const found = await findProjectForUser(await requireUser(), parsed.data);
  return { title: found ? `${found.project.name} · PTM` : "PTM" };
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ task?: string; view?: string }>;
}) {
  const [{ projectId }, { task: taskParam, view: viewParam }] = await Promise.all([params, searchParams]);
  const parsed = z.uuid().safeParse(projectId);
  if (!parsed.success) notFound();

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data);
  if (!found) notFound();
  // The sidebar around this page belongs to the Workspace the member is working in. A project of another
  // Workspace of theirs switches to it first, so the sidebar and the page always agree.
  if (found.workspace.uuid !== (await getActiveWorkspace(user)).uuid) {
    const here = new URLSearchParams();
    if (viewParam === "board" || viewParam === "list") here.set("view", viewParam);
    if (openTask(taskParam)) here.set("task", taskParam as string);
    const query = here.size > 0 ? `?${here}` : "";
    redirect(`/workspace/switch?to=${found.workspace.uuid}&next=${encodeURIComponent(`/projects/${found.project.uuid}${query}`)}`);
  }
  // An address that names a view wins; otherwise the one this member used last here.
  const view = viewParam === "board" || viewParam === "list" ? viewParam : found.viewPrefs.view;

  // The description is only needed for the task whose panel is open.
  const openTaskUuid = z.uuid().safeParse(taskParam);
  const [members, labels, sections, phases, statuses, tasks, subtasks, description, comments, activity, myDayDate, reminder] = await Promise.all([
    listWorkspaceMembers(found.workspace),
    listLabels(found.workspace),
    listSections(found.workspace, found.project.id),
    listPhases(found.workspace, found.project.id),
    listProjectStatuses(found.workspace, found.project.id),
    listProjectTasks(found.workspace, found.project),
    listProjectSubtasks(found.workspace, found.project),
    openTaskUuid.success ? getTaskDescription(found.workspace, found.project.id, openTaskUuid.data) : { doc: null, version: 0 },
    openTaskUuid.success ? listTaskComments(found.workspace, found.project.id, openTaskUuid.data) : [],
    openTaskUuid.success ? listTaskActivity(found.workspace, found.project.id, openTaskUuid.data) : [],
    openTaskUuid.success ? getMyDayDate(found.workspace, openTaskUuid.data) : null,
    openTaskUuid.success ? getReminder(found.workspace, openTaskUuid.data) : null,
  ]);

  // The date where this person is (from the browser's time zone), so the overdue count agrees with what the list shows.
  const today = await getToday();
  const closed = new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid));
  // The panel opens for a task or for a subtask; the board shows only the tasks.
  const selectedTask = tasks.find((t) => t.uuid === taskParam) ?? subtasks.find((t) => t.uuid === taskParam) ?? null;
  const parentTask = selectedTask?.parentUuid ? tasks.find((t) => t.uuid === selectedTask.parentUuid) : undefined;
  const baseHref = `/projects/${found.project.uuid}?view=${view}&task=`;
  const overdueCount = tasks.filter((t) => t.dueDate && t.dueDate < today && !closed.has(t.statusUuid)).length;

  return (
    <>
      <ViewPrefsProvider key={found.project.uuid} projectUuid={found.project.uuid} initial={found.viewPrefs}>
        <div className="relative flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
            <ProjectHeader
              project={found.project}
              isFavorite={found.isFavorite}
              members={members.map((m) => ({ id: m.uuid, name: m.name }))}
              view={view}
              overdueCount={overdueCount}
              inviteRoles={rolesAssignableBy(found.workspace.role)}
              canEditProject={canEditProject(found.workspace.role)}
              statuses={statuses}
              labels={labels}
              sections={sections}
              phases={phases}
            />
            {view === "board" ? (
              <TaskBoard
                projectUuid={found.project.uuid}
                statuses={statuses}
                phases={phases}
                tasks={tasks}
                serverToday={today}
                selectedTaskUuid={selectedTask?.uuid ?? null}
              />
            ) : tasks.length === 0 ? (
              <EmptyState
                title="No tasks yet"
                description="Tasks you add to this project will show up here."
                action={<AddTaskButton projectUuid={found.project.uuid} />}
              />
            ) : (
              <TaskList
                projectUuid={found.project.uuid}
                statuses={statuses}
                sections={sections}
                phases={phases}
                tasks={tasks}
                subtasks={subtasks}
                serverToday={today}
                selectedTaskUuid={selectedTask?.uuid ?? null}
              />
            )}
          </div>
          <TaskPanelSlot>
            {selectedTask && (
            <TaskPanel
              key={selectedTask.uuid}
              projectUuid={found.project.uuid}
              task={selectedTask}
              description={description}
              comments={comments}
              activity={activity}
              currentMemberUuid={found.workspace.memberUuid}
              canModerate={found.workspace.role === "owner" || found.workspace.role === "admin"}
              subtasks={subtasks.filter((t) => t.parentUuid === selectedTask.uuid)}
              parent={parentTask ? { uuid: parentTask.uuid, key: parentTask.key, title: parentTask.title } : null}
              taskHrefBase={baseHref}
              statuses={statuses}
              people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
              labels={labels}
              sections={sections}
              phases={phases}
              serverToday={today}
              myDayDate={myDayDate}
              reminder={reminder}
              closeHref={`/projects/${found.project.uuid}?view=${view}`}
            />
            )}
          </TaskPanelSlot>
        </div>
      </ViewPrefsProvider>
    </>
  );
}
