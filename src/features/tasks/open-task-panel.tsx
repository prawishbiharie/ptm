import { z } from "zod";
import { TaskPanel } from "@/features/tasks/task-panel";
import type { CurrentUser } from "@/server/auth/session";
import { listTaskActivity } from "@/server/activity/log";
import { listTaskComments } from "@/server/comments/queries";
import { listLabels } from "@/server/labels/labels";
import { findProjectForUser, listWorkspaceMembers } from "@/server/projects/queries";
import { listPhases } from "@/server/phases/phases";
import { listSections } from "@/server/sections/sections";
import { findTaskProjectUuid } from "@/server/tasks/my-tasks";
import { getTaskDescription, listProjectStatuses, listProjectSubtasks, listProjectTasks } from "@/server/tasks/queries";
import { getMyDayDate } from "@/server/my-day/my-day";
import { getReminder } from "@/server/reminders/reminders";
import type { WorkspaceContext } from "@/server/workspaces/context";

/**
 * The side panel for `?task=<uuid>` on a page that is not the task's own project page (My Tasks, Calendar): the same panel the
 * project pages use. Returns the panel and the open task's id, or nulls when the parameter is missing, not a task, or not one the
 * member can open. `taskHrefBase` is where a subtask or parent link goes (`"/my-tasks?task="`), `closeHref` where closing returns.
 */
export async function openTaskPanel({
  user,
  workspace,
  taskParam,
  taskHrefBase,
  closeHref,
  serverToday,
}: {
  user: CurrentUser;
  workspace: WorkspaceContext;
  taskParam: string | undefined;
  taskHrefBase: string;
  closeHref: string;
  serverToday: string;
}): Promise<{ panel: React.ReactNode; taskUuid: string | null }> {
  const taskUuid = z.uuid().safeParse(taskParam);
  if (!taskUuid.success) return { panel: null, taskUuid: null };
  const projectUuid = await findTaskProjectUuid(workspace, taskUuid.data);
  const found = projectUuid ? await findProjectForUser(user, projectUuid) : null;
  if (!found) return { panel: null, taskUuid: null };

  const [members, labels, sections, phases, statuses, projectTasks, subtasks, description, comments, activity, myDayDate, reminder] = await Promise.all([
    listWorkspaceMembers(found.workspace),
    listLabels(found.workspace),
    listSections(found.workspace, found.project.id),
    listPhases(found.workspace, found.project.id),
    listProjectStatuses(found.workspace, found.project.id),
    listProjectTasks(found.workspace, found.project),
    listProjectSubtasks(found.workspace, found.project),
    getTaskDescription(found.workspace, found.project.id, taskUuid.data),
    listTaskComments(found.workspace, found.project.id, taskUuid.data),
    listTaskActivity(found.workspace, found.project.id, taskUuid.data),
    getMyDayDate(workspace, taskUuid.data),
    getReminder(workspace, taskUuid.data),
  ]);
  const selected = projectTasks.find((t) => t.uuid === taskUuid.data) ?? subtasks.find((t) => t.uuid === taskUuid.data) ?? null;
  if (!selected) return { panel: null, taskUuid: null };
  const parent = selected.parentUuid ? projectTasks.find((t) => t.uuid === selected.parentUuid) : undefined;
  return {
    taskUuid: taskUuid.data,
    panel: (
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
        taskHrefBase={taskHrefBase}
        statuses={statuses}
        people={members.map((m) => ({ uuid: m.uuid, name: m.name }))}
        labels={labels}
        sections={sections}
        phases={phases}
        serverToday={serverToday}
        myDayDate={myDayDate}
        reminder={reminder}
        closeHref={closeHref}
      />
    ),
  };
}
