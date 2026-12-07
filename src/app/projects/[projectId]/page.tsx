import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { rolesAssignableBy } from "@/lib/roles";
import { EmptyState } from "@/components/ui/empty-state";
import { ProjectHeader } from "@/features/projects/project-header";
import { TaskBoard } from "@/features/tasks/task-board";
import { TaskList } from "@/features/tasks/task-list";
import { TaskPanel } from "@/features/tasks/task-panel";
import { ViewPrefsProvider } from "@/features/projects/view-prefs";
import { VisitTracker } from "@/features/projects/visit-tracker";
import { AppShell } from "@/features/shell/app-shell";
import { requireUser } from "@/server/auth/session";
import { listTaskActivity } from "@/server/activity/log";
import { listTaskComments } from "@/server/comments/queries";
import { findProjectForUser, listWorkspaceMembers } from "@/server/projects/queries";
import { getTaskDescription, listProjectStatuses, listProjectSubtasks, listProjectTasks } from "@/server/tasks/queries";

async function ProjectPage({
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
  // An address that names a view wins; otherwise the one this member used last here.
  const view = viewParam === "board" || viewParam === "list" ? viewParam : found.viewPrefs.view;

  // The description is only needed for the task whose panel is open.
  const openTaskUuid = z.uuid().safeParse(taskParam);
  const [members, statuses, tasks, subtasks, description, comments, activity] = await Promise.all([
    listWorkspaceMembers(found.workspace),
    listProjectStatuses(found.workspace, found.project.id),
    listProjectTasks(found.workspace, found.project),
    listProjectSubtasks(found.workspace, found.project),
    openTaskUuid.success ? getTaskDescription(found.workspace, found.project.id, openTaskUuid.data) : null,
    openTaskUuid.success ? listTaskComments(found.workspace, found.project.id, openTaskUuid.data) : [],
    openTaskUuid.success ? listTaskActivity(found.workspace, found.project.id, openTaskUuid.data) : [],
  ]);

  // "Today" is the UTC date for now; a per-user time zone comes with user settings.
  const today = new Date().toISOString().slice(0, 10);
  const closed = new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid));
  // The panel opens for a task or for a subtask; the board shows only the tasks.
  const selectedTask = tasks.find((t) => t.uuid === taskParam) ?? subtasks.find((t) => t.uuid === taskParam) ?? null;
  const parentTask = selectedTask?.parentUuid ? tasks.find((t) => t.uuid === selectedTask.parentUuid) : undefined;
  const baseHref = `/projects/${found.project.uuid}?view=${view}&task=`;
  const overdueCount = tasks.filter((t) => t.dueDate && t.dueDate < today && !closed.has(t.statusUuid)).length;

  return (
    <AppShell user={user} workspace={found.workspace} projectUuid={found.project.uuid}>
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
              statuses={statuses}
            />
            {view === "board" ? (
              <TaskBoard
                projectUuid={found.project.uuid}
                statuses={statuses}
                tasks={tasks}
                serverToday={today}
                selectedTaskUuid={selectedTask?.uuid ?? null}
              />
            ) : tasks.length === 0 ? (
              <EmptyState title="No tasks yet" description="Tasks you add to this project will show up here." />
            ) : (
              <TaskList
                projectUuid={found.project.uuid}
                statuses={statuses}
                tasks={tasks}
                subtasks={subtasks}
                serverToday={today}
                selectedTaskUuid={selectedTask?.uuid ?? null}
              />
            )}
          </div>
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
              serverToday={today}
              closeHref={`/projects/${found.project.uuid}?view=${view}`}
            />
          )}
        </div>
      </ViewPrefsProvider>
      <VisitTracker uuid={found.project.uuid} />
    </AppShell>
  );
}

export default function Page(props: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ task?: string; view?: string }>;
}) {
  return (
    <Suspense>
      <ProjectPage params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
