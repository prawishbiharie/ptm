"use client";

import { markPanelPending } from "@/features/tasks/panel-pending";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CornerDownRight, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { calendarHref, formatCalendarTitle, FULL_WEEKDAY_NAMES, shiftAnchor, visibleDays, WEEKDAY_NAMES, type CalendarView } from "@/lib/calendar";
import { formatShortDate, weekdayOf } from "@/lib/dates";
import { priorityLabel, type Priority } from "@/lib/task-fields";
import { isCallFailure, safe } from "@/lib/safe-action";
import { useToast } from "@/features/shell/toast";
import { updateTaskAction } from "@/features/tasks/actions";
import { useQuickAdd } from "@/features/tasks/quick-add";
import { useToday } from "@/features/tasks/use-today";
import type { CalendarTask } from "@/server/tasks/calendar";

const navButton = "touch-target inline-flex size-8 items-center justify-center rounded-control text-fg-2 hover:bg-hover hover:text-fg";
const segmentClass = (active: boolean) =>
  cn("touch-target inline-flex h-7 items-center rounded-[5px] px-2.5 text-[13px]", active ? "bg-s1 text-fg shadow-sm" : "text-fg-2 hover:text-fg");

/** At most this many tasks show in a month cell on a wide screen; the rest are behind "+N more" (the week lists them all). */
const MONTH_CELL_LIMIT = 3;

/** The colored edge of a chip: priority without taking width. The words are in the chip for screen readers. */
const priorityEdge: Record<Priority, string> = {
  urgent: "border-l-danger",
  high: "border-l-warning",
  medium: "border-l-fg-3",
  low: "border-l-line-strong",
  none: "border-l-transparent",
};

/**
 * The Calendar: tasks on the day they are due, as a month grid or a week. Drag a task onto another day to change its due
 * date; a "+" on a day (or a double-click on it) adds a task due that day. Left and right arrows page, "T" jumps to today.
 * On a narrow screen the days stack in one column (the month leaves out days with nothing due).
 */
export function Calendar({
  tasks,
  view,
  anchor,
  all,
  solo = false,
  truncated,
  serverToday,
  selectedTaskUuid,
}: {
  tasks: CalendarTask[];
  view: CalendarView;
  /** A day inside the month or week shown. */
  anchor: string;
  /** The Workspace has one member: no Mine/Everyone choice. */
  solo?: boolean;
  /** Everyone's tasks instead of only the member's own. */
  all: boolean;
  /** The page holds more tasks than the Calendar loads. */
  truncated: boolean;
  serverToday: string;
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const showToast = useToast();
  const router = useRouter();
  const { open: openQuickAdd } = useQuickAdd();
  const [, startTransition] = useTransition();
  const [shown, applyChange] = useOptimistic(tasks, (current, change: { uuid: string; dueDate: string }) =>
    current.map((t) => (t.uuid === change.uuid ? { ...t, dueDate: change.dueDate } : t)),
  );
  const [dragging, setDragging] = useState<CalendarTask | null>(null);
  const sensors = useSensors(
    // A small distance keeps a plain click a click (it opens the task) instead of starting a drag.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const link = (next: { view?: CalendarView; date?: string | null; all?: boolean }) =>
    calendarHref({ view: next.view ?? view, date: next.date === undefined ? anchor : next.date, all: next.all ?? all });
  const previousHref = link({ date: shiftAnchor(view, anchor, -1) });
  const nextHref = link({ date: shiftAnchor(view, anchor, 1) });
  const todayHref = link({ date: null });

  // Stacked in one column (a phone), the month opens at today instead of at the first of the grid's days.
  useEffect(() => {
    const el = document.querySelector("[data-calendar-today]");
    const grid = el?.parentElement;
    // Only the grid scrolls (scrollIntoView would also push the page header out of sight).
    if (el && grid && grid.clientWidth < 760) grid.scrollTop += el.getBoundingClientRect().top - grid.getBoundingClientRect().top;
  }, [anchor, view]);

  // Left and right arrows page through the months or weeks, "T" goes back to today (never while typing or with a dialog, menu or the task panel in use).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.closest("aside"))) return;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (event.key === "ArrowLeft") router.push(previousHref, { scroll: false });
      else if (event.key === "ArrowRight") router.push(nextHref, { scroll: false });
      else if (event.key.toLowerCase() === "t") router.push(todayHref, { scroll: false });
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, previousHref, nextHref, todayHref]);

  const days = visibleDays(view, anchor);
  const month = anchor.slice(0, 7);
  const byDay = new Map<string, CalendarTask[]>();
  for (const task of shown) byDay.set(task.dueDate, [...(byDay.get(task.dueDate) ?? []), task]);
  const period = view === "month" ? "this month" : "this week";

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    const task = shown.find((t) => t.uuid === active.id);
    const dueDate = over ? String(over.id) : null;
    if (!task || !dueDate || dueDate === task.dueDate) return;
    startTransition(async () => {
      applyChange({ uuid: task.uuid, dueDate });
      const result = await safe(updateTaskAction)(task.project.uuid, task.uuid, { dueDate });
      if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-2 px-8 py-4 @max-[600px]:px-5">
        <div className="flex items-center gap-0.5">
          <Link href={previousHref} aria-label={view === "month" ? "Previous month" : "Previous week"} title="Previous (←)" className={navButton}>
            <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link href={nextHref} aria-label={view === "month" ? "Next month" : "Next week"} title="Next (→)" className={navButton}>
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
        <h2 className="m-0 min-w-0 text-base font-medium text-fg" aria-live="polite">
          {formatCalendarTitle(view, anchor)}
        </h2>
        <Link
          href={todayHref}
          title="Today (T)"
          className="touch-target inline-flex h-8 items-center rounded-control border border-line px-3 text-[13px] text-fg-2 hover:border-line-strong hover:text-fg"
        >
          Today
        </Link>
        <span className="text-[13px] text-fg-3 @max-[600px]:hidden">
          {shown.length} {shown.length === 1 ? "task" : "tasks"}
          {truncated ? " or more" : ""}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {!solo && (
          <nav aria-label="Whose tasks" className="flex rounded-control bg-neutral-tint p-0.5">
            <Link href={link({ all: false })} aria-current={!all ? "true" : undefined} title="Tasks assigned to you" className={segmentClass(!all)}>
              Mine
            </Link>
            <Link href={link({ all: true })} aria-current={all ? "true" : undefined} title="Every task you can see" className={segmentClass(all)}>
              Everyone
            </Link>
          </nav>
          )}
          <nav aria-label="Calendar view" className="flex rounded-control bg-neutral-tint p-0.5">
            <Link href={link({ view: "month" })} aria-current={view === "month" ? "true" : undefined} className={segmentClass(view === "month")}>
              Month
            </Link>
            <Link href={link({ view: "week" })} aria-current={view === "week" ? "true" : undefined} className={segmentClass(view === "week")}>
              Week
            </Link>
          </nav>
        </div>
      </div>

      {truncated && (
        <p className="m-0 flex-none px-8 pb-2 text-[13px] text-fg-3 @max-[600px]:px-5">
          Too many tasks for one page: only the first {tasks.length} are shown. Switch to the week or to Mine to see the rest.
        </p>
      )}
      {shown.length === 0 && (
        <p className="m-0 flex-none px-8 pb-2 text-[13px] text-fg-3 @max-[600px]:px-5">
          Nothing is due {period}
          {all || solo ? "." : " for you. "}
          {!all && !solo && (
            <Link href={link({ all: true })} className="text-accent-text hover:underline">
              Show everyone&apos;s tasks
            </Link>
          )}
        </p>
      )}

      <DndContext
        sensors={sensors}
        onDragStart={({ active }) => setDragging(shown.find((t) => t.uuid === active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className="flex min-h-0 flex-1 flex-col px-8 pb-6 @max-[600px]:px-5">
          <div className="hidden grid-cols-7 border-b border-line pb-1.5 @min-[760px]:grid" aria-hidden="true">
            {WEEKDAY_NAMES.map((name) => (
              <div key={name} className="px-2 text-xs text-fg-3">
                {name}
              </div>
            ))}
          </div>
          <div
            className={cn(
              // Rows are as tall as their busiest day (never clipped) and share any room left over.
              "grid min-h-0 flex-1 grid-cols-1 gap-px overflow-y-auto rounded-control border border-line bg-line @min-[760px]:auto-rows-[minmax(min-content,1fr)] @min-[760px]:grid-cols-7 @min-[760px]:rounded-t-none @min-[760px]:border-t-0",
            )}
          >
            {days.map((day) => (
              <DayCell
                key={day}
                day={day}
                today={today}
                outside={view === "month" && day.slice(0, 7) !== month}
                tasks={byDay.get(day) ?? []}
                view={view}
                selectedTaskUuid={selectedTaskUuid}
                openHref={(uuid) => calendarHref({ view, date: anchor, all, task: uuid })}
                moreHref={calendarHref({ view: "week", date: day, all })}
                onAdd={() => openQuickAdd({ dueDate: day })}
              />
            ))}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>{dragging ? <Chip task={dragging} view={view} overlay /> : null}</DragOverlay>
      </DndContext>
    </div>
  );
}

function DayCell({
  day,
  today,
  outside,
  tasks,
  view,
  selectedTaskUuid,
  openHref,
  moreHref,
  onAdd,
}: {
  day: string;
  today: string;
  outside: boolean;
  tasks: CalendarTask[];
  view: CalendarView;
  selectedTaskUuid: string | null;
  openHref: (taskUuid: string) => string;
  /** The week that lists every task of this day. */
  moreHref: string;
  onAdd: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const isToday = day === today;
  const weekend = weekdayOf(day) === 0 || weekdayOf(day) === 6;
  const dayNumber = Number(day.slice(8));
  const weekday = FULL_WEEKDAY_NAMES[(weekdayOf(day) + 6) % 7];
  const label = `${weekday}, ${formatShortDate(day)}`;
  const hidden = view === "month" ? Math.max(0, tasks.length - MONTH_CELL_LIMIT) : 0;
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      data-calendar-today={isToday ? "" : undefined}
      // A double-click on the empty part of a day adds a task due that day.
      onDoubleClick={(event) => {
        if (!(event.target as HTMLElement).closest("a, button")) onAdd();
      }}
      className={cn(
        "group/day flex min-w-0 flex-col gap-1 bg-s0 p-1.5",
        view === "month" ? "@min-[760px]:min-h-28" : "@min-[760px]:min-h-80",
        weekend && "bg-s1/60",
        outside && "bg-s1",
        isToday && "bg-accent-tint/40",
        isOver && "bg-accent-tint",
        // On a narrow screen the month lists only the days that have something due, plus today.
        view === "month" && tasks.length === 0 && !isToday && "@max-[759px]:hidden",
      )}
    >
      <div className="flex items-center gap-2 px-1">
        <span
          className={cn(
            "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs",
            isToday ? "bg-accent font-medium text-accent-fg" : outside ? "text-fg-3" : "text-fg-2",
          )}
        >
          {dayNumber === 1 && view === "month" ? formatShortDate(day) : dayNumber}
        </span>
        {/* Where the column header is not there (narrow screens) the weekday is written out. */}
        <span className={cn("text-xs @min-[760px]:hidden", isToday ? "text-fg-2" : "text-fg-3")}>{isToday ? `${weekday} · Today` : weekday}</span>
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add a task due ${label}`}
          title="Add a task"
          className="touch-target ml-auto flex size-6 flex-none items-center justify-center rounded-control text-fg-3 hover:bg-hover hover:text-fg focus-visible:opacity-100 @min-[760px]:opacity-0 @min-[760px]:group-hover/day:opacity-100"
        >
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {tasks.map((task, index) => (
          <li key={task.uuid} className={index >= MONTH_CELL_LIMIT && view === "month" ? "@min-[760px]:hidden" : undefined}>
            <DraggableChip task={task} view={view} href={openHref(task.uuid)} selected={task.uuid === selectedTaskUuid} />
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <Link
          href={moreHref}
          scroll={false}
          className="hidden rounded-control px-2 py-0.5 text-xs text-fg-3 no-underline hover:bg-hover hover:text-fg @min-[760px]:block"
        >
          +{hidden} more
        </Link>
      )}
    </section>
  );
}

function DraggableChip({ task, view, href, selected }: { task: CalendarTask; view: CalendarView; href: string; selected: boolean }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: task.uuid });
  return (
    <div ref={setNodeRef} {...listeners} className={cn("touch-manipulation", isDragging && "opacity-40")}>
      <Chip task={task} view={view} href={href} selected={selected} />
    </div>
  );
}

function Chip({ task, view, href, selected = false, overlay = false }: { task: CalendarTask; view: CalendarView; href?: string; selected?: boolean; overlay?: boolean }) {
  const week = view === "week";
  const className = cn(
    "relative flex w-full min-w-0 items-start gap-1.5 rounded-control border border-l-[3px] border-line bg-s1 px-2 py-1 text-[13px] leading-snug text-fg no-underline",
    priorityEdge[task.priority],
    selected ? "border-accent border-l-accent bg-accent-tint" : "hover:border-line-strong",
    overlay && "shadow-md",
    task.done && "text-fg-3",
  );
  const content = (
    <>
      {task.isSubtask && <CornerDownRight size={12} strokeWidth={1.75} className="mt-[3px] flex-none text-fg-3" aria-label="Subtask" />}
      <span className="min-w-0 flex-1">
        <span className={cn("break-words", week ? "line-clamp-3" : "line-clamp-2", task.done && "line-through")}>{task.title}</span>
        {week && (
          <span className="mt-0.5 block truncate text-[11px] text-fg-3">
            {task.key} · {task.project.name}
          </span>
        )}
      </span>
      {task.priority !== "none" && task.priority !== "low" && <span className="sr-only">{priorityLabel[task.priority]} priority</span>}
      {task.done && <span className="sr-only">Done</span>}
    </>
  );
  return href ? (
    <Link href={href} scroll={false} draggable={false} onClick={selected ? undefined : markPanelPending} title={`${task.key} · ${task.project.name}`} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
