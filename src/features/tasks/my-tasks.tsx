"use client";

import { markPanelPending } from "@/features/tasks/panel-pending";
import { useOptimistic, useState, useTransition } from "react";
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import Link from "next/link";
import { Check, CalendarCheck, Sun, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DueChip } from "@/components/ui/due-chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuCheckboxItem, MenuContent, MenuTrigger } from "@/components/ui/menu";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { ProjectIcon } from "@/components/ui/project-icon";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { SwipeRow } from "@/components/ui/swipe-row";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import { formatDayHeading } from "@/lib/dates";
import type { MyTask } from "@/server/tasks/my-tasks";
import { useToast } from "@/features/shell/toast";
import { setTaskDoneAction } from "./actions";
import { addToMyDayAction, removeFromMyDayAction, reorderMyDayAction } from "./my-day-actions";
import { RepeatMark } from "./repeat-mark";
import { OpenSubtasksDialog } from "./open-subtasks-dialog";
import { PlanMyDayDialog } from "./plan-my-day-dialog";
import { useToday } from "./use-today";
import { isCallFailure, safe } from "@/lib/safe-action";

type TabId = "myday" | "today" | "upcoming" | "overdue";

/** Which tab a task belongs to, by its due date. Undated tasks wait under Upcoming. */
function tabOf(task: MyTask, today: string): TabId {
  if (!task.dueDate) return "upcoming";
  if (task.dueDate === today) return "today";
  if (task.dueDate < today) return "overdue";
  return "upcoming";
}

const emptyText: Record<TabId, { title: string; description: string }> = {
  myday: { title: "Nothing planned yet", description: "Pick what you will work on today. Only you see this list." },
  today: { title: "All clear", description: "Nothing is due today." },
  upcoming: { title: "Nothing coming up", description: "Tasks assigned to you with a later or no due date show up here." },
  overdue: { title: "Nothing overdue", description: "You are on top of everything." },
};

/**
 * My Tasks: the tasks assigned to the signed-in member, in tabs for Today, Upcoming and Overdue.
 * Completed tasks are hidden unless switched on under Display.
 */
export function MyTasks({ tasks, serverToday, selectedTaskUuid, startPlanning = false }: { tasks: MyTask[]; serverToday: string; /** Open the planning pass on arrival (`?plan=1`, from the command palette). */ startPlanning?: boolean; /** The task open in the side panel, if any. */ selectedTaskUuid: string | null }) {
  const today = useToday(serverToday);
  const [tab, setTab] = useState<TabId>("myday");
  const [planning, setPlanning] = useState(startPlanning);
  const [showCompleted, setShowCompleted] = useState(false);
  const [, startTransition] = useTransition();
  const [shown, applyChange] = useOptimistic(tasks, (current, change: { uuid: string; done?: boolean; planDate?: string | null; order?: string[] }) =>
    change.order
      ? current.map((t) => (change.order!.includes(t.uuid) ? { ...t, planPosition: change.order!.indexOf(t.uuid) } : t))
      : current.map((t) =>
      t.uuid === change.uuid
        ? { ...t, done: change.done ?? t.done, planDate: change.planDate === undefined ? t.planDate : change.planDate, planPosition: change.planDate ? 1e6 : t.planPosition }
        : t,
    ),
  );

  const [prompt, setPrompt] = useState<MyTask | null>(null);
  const showToast = useToast();

  function toggleDone(task: MyTask, done: boolean, confirmed = false) {
    // Marking a task Done while it has open subtasks needs a yes first.
    if (done && !confirmed && task.subtaskOpen > 0) {
      setPrompt(task);
      return;
    }
    startTransition(async () => {
      applyChange({ uuid: task.uuid, done });
      const result = await safe(setTaskDoneAction)(task.project.uuid, task.uuid, done, confirmed);
      // The page was out of date and the task has open subtasks after all: ask now.
      if (!result.ok && "openSubtasks" in result && result.openSubtasks) setPrompt({ ...task, subtaskOpen: result.openSubtasks });
      // Any other refusal (too many changes at once, a task deleted meanwhile): the tick springs back, so say why.
      else if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
      if (result.ok && done) {
        showToast({
          message: `Completed “${task.title}”`,
          actionLabel: "Undo",
          onAction: async () => {
            // My Tasks does not know the earlier status, so Undo reopens the task the way unticking it does.
            const undone = await safe(setTaskDoneAction)(task.project.uuid, task.uuid, false);
            return undone.ok ? null : undone.error;
          },
        });
      }
    });
  }

  function setPlanned(task: MyTask, planned: boolean) {
    startTransition(async () => {
      applyChange({ uuid: task.uuid, planDate: planned ? today : null });
      const result = planned ? await safe(addToMyDayAction)(task.uuid, today) : await safe(removeFromMyDayAction)(task.uuid);
      if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
    });
  }

  function reorderDay(uuids: string[]) {
    startTransition(async () => {
      applyChange({ uuid: "", order: uuids });
      const result = await safe(reorderMyDayAction)(today, uuids);
      if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
    });
  }

  const visible = shown.filter((t) => showCompleted || !t.done);
  const byTab: Record<TabId, MyTask[]> = { myday: [], today: [], upcoming: [], overdue: [] };
  for (const task of visible) byTab[tabOf(task, today)].push(task);
  // My Day is its own list: what was planned for today, in the member's order (a task also stays in its due-date tab).
  byTab.myday = visible.filter((t) => t.planDate === today).sort((a, b) => a.planPosition - b.planPosition);
  const dayTotal = shown.filter((t) => t.planDate === today).length;
  const dayDone = shown.filter((t) => t.planDate === today && t.done).length;
  // Overdue: oldest first. Today and Upcoming keep the server's order (soonest due, undated last).
  byTab.overdue.sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
  const openCount = (id: TabId) => byTab[id].filter((t) => !t.done).length;

  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center border-b border-line px-8 @max-[600px]:px-5">
        <TabsList>
          <TabsTab value="myday">
            My Day <Count n={shown.filter((t) => t.planDate === today && !t.done).length} />
          </TabsTab>
          <TabsTab value="today">
            Today <Count n={openCount("today")} />
          </TabsTab>
          <TabsTab value="upcoming">
            Upcoming <Count n={openCount("upcoming")} />
          </TabsTab>
          <TabsTab value="overdue">
            Overdue <Count n={openCount("overdue")} danger />
          </TabsTab>
        </TabsList>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" onClick={() => setPlanning(true)}>
            <CalendarCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            <span className="@max-[760px]:sr-only">Plan my day</span>
          </Button>
          <Menu>
            <MenuTrigger render={<Button variant="ghost" />} aria-label="Display options">
              <SlidersHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="@max-[760px]:sr-only">Display</span>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuCheckboxItem checked={showCompleted} onCheckedChange={setShowCompleted}>
                Show completed tasks
              </MenuCheckboxItem>
            </MenuContent>
          </Menu>
        </div>
      </div>

      {(["myday", "today", "upcoming", "overdue"] as const).map((id) => (
        <TabsPanel key={id} value={id} className="w-full max-w-[1000px] flex-1 px-8 pt-4 pb-16 @max-[600px]:px-3">
          {id === "myday" && dayTotal > 0 && (
            <p className="m-0 mb-2 px-2 text-[13px] text-fg-3">
              {dayDone} of {dayTotal} done
            </p>
          )}
          {byTab[id].length === 0 ? (
            <EmptyState
              icon={id === "today" || id === "myday" ? (id === "today" ? <Check size={22} strokeWidth={1.75} aria-hidden="true" /> : <Sun size={22} strokeWidth={1.75} aria-hidden="true" />) : undefined}
              title={emptyText[id].title}
              description={emptyText[id].description}
              action={id === "myday" ? <Button variant="primary" onClick={() => setPlanning(true)}>Plan my day</Button> : undefined}
            />
          ) : (
            <TaskGroups tasks={byTab[id]} grouped={id === "upcoming"} today={today} selectedTaskUuid={selectedTaskUuid} onToggleDone={toggleDone} onTogglePlan={setPlanned} onReorder={id === "myday" ? reorderDay : undefined} />
          )}
          {!showCompleted && id === "today" && (
            <p className="mt-6 flex items-center gap-2 border-t border-line px-2 pt-4 text-[13px] text-fg-3">
              <Check size={14} strokeWidth={1.75} aria-hidden="true" />
              Completed tasks are hidden. Change this under Display.
            </p>
          )}
        </TabsPanel>
      ))}
      <PlanMyDayDialog open={planning} onOpenChange={setPlanning} tasks={shown} today={today} onAdd={(t) => setPlanned(t, true)} onDrop={(t) => setPlanned(t, false)} />
      <OpenSubtasksDialog
        prompt={prompt ? { title: prompt.title, count: prompt.subtaskOpen } : null}
        onResolve={(confirmed) => {
          if (confirmed && prompt) toggleDone(prompt, true, true);
          setPrompt(null);
        }}
      />
    </Tabs>
  );
}

function Count({ n, danger = false }: { n: number; danger?: boolean }) {
  if (n === 0 && danger) return null;
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-xs",
        danger ? "bg-danger-tint text-danger-text" : "text-fg-3",
      )}
    >
      {n}
    </span>
  );
}

/** Rows in order; Upcoming adds a heading per day (and "No date" last). */
function TaskGroups({
  tasks,
  grouped,
  today,
  selectedTaskUuid,
  onToggleDone,
  onTogglePlan,
  onReorder,
}: {
  /** When given, the rows can be dragged into a new order (My Day); called with the new order of all task ids. */
  onReorder?: (uuids: string[]) => void;
  tasks: MyTask[];
  grouped: boolean;
  today: string;
  selectedTaskUuid: string | null;
  onToggleDone: (task: MyTask, done: boolean) => void;
  onTogglePlan: (task: MyTask, planned: boolean) => void;
}) {
  if (onReorder) return <SortableRows tasks={tasks} today={today} selectedTaskUuid={selectedTaskUuid} onToggleDone={onToggleDone} onTogglePlan={onTogglePlan} onReorder={onReorder} />;
  if (!grouped) {
    return (
      <ul className="m-0 list-none p-0">
        {tasks.map((task) => (
          <Row key={task.uuid} task={task} today={today} selected={task.uuid === selectedTaskUuid} planned={task.planDate === today} onToggleDone={onToggleDone} onTogglePlan={onTogglePlan} />
        ))}
      </ul>
    );
  }

  const groups: Array<{ date: string | null; tasks: MyTask[] }> = [];
  for (const task of tasks) {
    const last = groups[groups.length - 1];
    if (last && last.date === task.dueDate) last.tasks.push(task);
    else groups.push({ date: task.dueDate, tasks: [task] });
  }

  return (
    <>
      {groups.map((group) => (
        <section key={group.date ?? "none"} className="mb-4">
          <h2 className="m-0 flex h-9 items-center px-2 text-[13px] font-medium text-fg">
            {group.date ? formatDayHeading(group.date, today) : "No date"}
            <span className="ml-2 font-normal text-fg-3">{group.tasks.length}</span>
          </h2>
          <ul className="m-0 list-none p-0">
            {group.tasks.map((task) => (
              <Row key={task.uuid} task={task} today={today} selected={task.uuid === selectedTaskUuid} planned={task.planDate === today} onToggleDone={onToggleDone} onTogglePlan={onTogglePlan} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The My Day list: rows draggable with the mouse, a long press on touch, or the keyboard (Space, arrows, Space). */
function SortableRows({
  tasks,
  today,
  selectedTaskUuid,
  onToggleDone,
  onTogglePlan,
  onReorder,
}: {
  tasks: MyTask[];
  today: string;
  selectedTaskUuid: string | null;
  onToggleDone: (task: MyTask, done: boolean) => void;
  onTogglePlan: (task: MyTask, planned: boolean) => void;
  onReorder: (uuids: string[]) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = tasks.map((t) => t.uuid);
  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className="m-0 list-none p-0">
          {tasks.map((task) => (
            <SortableRow key={task.uuid} task={task} today={today} selected={task.uuid === selectedTaskUuid} onToggleDone={onToggleDone} onTogglePlan={onTogglePlan} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow(props: { task: MyTask; today: string; selected: boolean; onToggleDone: (task: MyTask, done: boolean) => void; onTogglePlan: (task: MyTask, planned: boolean) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.task.uuid });
  return (
    <Row
      {...props}
      planned
      itemProps={{ ref: setNodeRef, style: { transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition, zIndex: isDragging ? 20 : undefined }, ...attributes, ...listeners }}
    />
  );
}

function Row({
  task,
  today,
  selected,
  planned,
  onToggleDone,
  onTogglePlan,
  itemProps,
}: {
  itemProps?: React.ComponentProps<"li">;
  task: MyTask;
  today: string;
  selected: boolean;
  planned: boolean;
  onToggleDone: (task: MyTask, done: boolean) => void;
  onTogglePlan: (task: MyTask, planned: boolean) => void;
}) {
  const due = task.dueDate && !task.done ? (
    <span className="flex items-center gap-1.5">
      <RepeatMark rule={task.recurrence} due={task.dueDate} />
      <DueChip date={task.dueDate} today={today} />
    </span>
  ) : null;
  return (
    <SwipeRow
      itemProps={itemProps}
      done={task.done}
      onSwipe={() => onToggleDone(task, !task.done)}
      className={cn(
        "group relative flex min-h-11 items-center gap-3 rounded-control px-2 @max-[700px]:items-start @max-[700px]:py-2",
        selected ? "bg-accent-tint" : "hover:bg-hover",
      )}
    >
      <button
        type="button"
        aria-label={task.done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        title={task.done ? "Reopen" : "Complete"}
        onClick={() => onToggleDone(task, !task.done)}
        className="relative z-10 -m-1 flex size-8 flex-none items-center justify-center rounded-full @max-[700px]:-mt-1.5"
      >
        <StatusGlyph category={task.done ? "done" : "not_started"} size={18} />
      </button>
      <span className="w-20 flex-none truncate font-mono text-xs text-fg-3 @max-[560px]:hidden">{task.key}</span>
      <div className="min-w-0 flex-1">
        <Link
          href={`/my-tasks?task=${task.uuid}`}
          scroll={false}
          onClick={selected ? undefined : markPanelPending}
          aria-current={selected ? "true" : undefined}
          className={cn(
            "block truncate text-sm text-fg outline-none after:absolute after:inset-0 after:rounded-control focus-visible:after:outline-2 focus-visible:after:outline-accent @max-[700px]:line-clamp-2 @max-[700px]:whitespace-normal",
            task.done && "text-fg-3 line-through",
          )}
        >
          {task.title}
        </Link>
        {/* Narrow screens: the project, priority and date go on a second line instead of being dropped. */}
        <div className="mt-1 hidden min-w-0 items-center gap-2 text-xs text-fg-3 @max-[700px]:flex">
          <span className="flex min-w-0 items-center gap-1.5">
            <ProjectIcon id={task.project.uuid} name={task.project.name} size={14} />
            <span className="truncate">{task.parent ? `${task.project.name} · in ${task.parent.title}` : task.project.name}</span>
          </span>
          <PriorityFlag priority={task.priority} />
          {due}
        </div>
      </div>
      {task.parent && (
        <span className="max-w-[30%] flex-none truncate text-xs text-fg-3 @max-[700px]:hidden" title={`Subtask of ${task.parent.key} ${task.parent.title}`}>
          in {task.parent.title}
        </span>
      )}
      <span className="flex w-40 flex-none items-center gap-1.5 truncate text-xs text-fg-2 @max-[700px]:hidden">
        <ProjectIcon id={task.project.uuid} name={task.project.name} size={16} />
        <span className="truncate">{task.project.name}</span>
      </span>
      <span className="flex w-4 flex-none justify-center @max-[700px]:hidden">
        <PriorityFlag priority={task.priority} />
      </span>
      <span className="flex w-24 flex-none justify-end @max-[700px]:hidden">{due}</span>
      {!task.done && (
        <button
          type="button"
          aria-label={planned ? `Remove ${task.title} from My Day` : `Add ${task.title} to My Day`}
          aria-pressed={planned}
          title={planned ? "Remove from My Day" : "Add to My Day"}
          onClick={() => onTogglePlan(task, !planned)}
          className={cn(
            "relative z-10 flex size-8 flex-none items-center justify-center rounded-full hover:bg-hover focus-visible:opacity-100 @max-[700px]:-mt-1",
            planned ? "text-accent" : "text-fg-3 opacity-0 group-hover:opacity-100 @max-[700px]:opacity-100",
          )}
        >
          <Sun size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </SwipeRow>
  );
}
