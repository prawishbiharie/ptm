import { CalendarDays } from "lucide-react";
import { Calendar } from "@/features/calendar/calendar";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { openTaskPanel } from "@/features/tasks/open-task-panel";
import { TaskPanelSlot } from "@/features/tasks/task-panel-slot";
import { calendarHref, calendarViews, parseDay, visibleDays, type CalendarView } from "@/lib/calendar";
import { requireUser } from "@/server/auth/session";
import { listCalendarTasks } from "@/server/tasks/calendar";
import { isSoloWorkspace } from "@/server/tasks/my-tasks";
import { getToday } from "@/server/time/today";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Calendar · PTM" };

/**
 * The Calendar: a month or a week of due dates. `?view=week`, `?date=<day>` (any day in the month or week), `?who=all`
 * (everyone's tasks, default only the member's own) and `?task=<uuid>` (the side panel, as on My Tasks).
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; who?: string; task?: string }> }) {
  const { view: viewParam, date: dateParam, who, task: taskParam } = await searchParams;
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  // The browser's own date takes over right after the first paint (see useToday).
  const serverToday = await getToday();

  const view: CalendarView = calendarViews.find((v) => v === viewParam) ?? "month";
  const anchor = parseDay(dateParam) ?? serverToday;
  // Alone in the Workspace, "Mine" and "Everyone" are the same, so the choice is not offered.
  const solo = await isSoloWorkspace(workspace);
  const all = who === "all" && !solo;
  const days = visibleDays(view, anchor);
  const { tasks, truncated } = await listCalendarTasks(workspace, days[0], days[days.length - 1], !all);

  const here = calendarHref({ view, date: dateParam ? anchor : null, all });
  const { panel, taskUuid } = await openTaskPanel({
    user,
    workspace,
    taskParam,
    taskHrefBase: `${here}${here.includes("?") ? "&" : "?"}task=`,
    closeHref: here,
    serverToday,
  });

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="@container flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex flex-none items-center gap-3 px-8 pt-6 @max-[600px]:px-5">
          <SidebarToggle className="-ml-2" />
          <CalendarDays size={20} strokeWidth={1.75} className="text-fg-2" aria-hidden="true" />
          <h1 className="text-xl font-medium text-fg">Calendar</h1>
        </header>
        <Calendar tasks={tasks} view={view} anchor={anchor} all={all} solo={solo} truncated={truncated} serverToday={serverToday} selectedTaskUuid={taskUuid} />
      </div>
      <TaskPanelSlot>{panel}</TaskPanelSlot>
    </div>
  );
}
