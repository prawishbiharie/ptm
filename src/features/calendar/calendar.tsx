"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { cn } from "@/lib/cn";
import { calendarHref, formatCalendarTitle, shiftAnchor, visibleDays, WEEKDAY_NAMES, type CalendarView } from "@/lib/calendar";
import { daysBetween, formatShortDate, weekdayOf } from "@/lib/dates";
import { isCallFailure, safe } from "@/lib/safe-action";
import { useToast } from "@/features/shell/toast";
import { updateTaskAction } from "@/features/tasks/actions";
import { useToday } from "@/features/tasks/use-today";
import type { CalendarTask } from "@/server/tasks/calendar";

const navButton = "inline-flex size-8 items-center justify-center rounded-control text-fg-2 hover:bg-hover hover:text-fg";
const segmentClass = (active: boolean) =>
  cn("inline-flex h-7 items-center rounded-[5px] px-2.5 text-[13px]", active ? "bg-s1 text-fg shadow-sm" : "text-fg-2 hover:text-fg");

/**
 * The Calendar: tasks on the day they are due, as a month grid or a week. Drag a task onto another day to change its due
 * date. On a narrow screen the days stack in one column (the month leaves out days with nothing due).
 */
export function Calendar({
  tasks,
  view,
  anchor,
  all,
  truncated,
  serverToday,
  selectedTaskUuid,
}: {
  tasks: CalendarTask[];
  view: CalendarView;
  /** A day inside the month or week shown. */
  anchor: string;
  /** Everyone's tasks instead of only the member's own. */
  all: boolean;
  /** The page holds more tasks than the Calendar loads. */
  truncated: boolean;
  serverToday: string;
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const showToast = useToast();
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

  // Stacked in one column (a phone), the month opens at today instead of at the first of the grid's days.
  useEffect(() => {
    const el = document.querySelector("[data-calendar-today]");
    if (el?.parentElement && el.parentElement.clientWidth < 760) el.scrollIntoView({ block: "start" });
  }, [anchor, view]);

  const days = visibleDays(view, anchor);
  const month = anchor.slice(0, 7);
  const byDay = new Map<string, CalendarTask[]>();
  for (const task of shown) byDay.set(task.dueDate, [...(byDay.get(task.dueDate) ?? []), task]);

  const link = (next: { view?: CalendarView; date?: string | null; all?: boolean }) =>
    calendarHref({ view: next.view ?? view, date: next.date === undefined ? anchor : next.date, all: next.all ?? all });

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
          <Link href={link({ date: shiftAnchor(view, anchor, -1) })} aria-label={view === "month" ? "Previous month" : "Previous week"} className={navButton}>
            <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link href={link({ date: shiftAnchor(view, anchor, 1) })} aria-label={view === "month" ? "Next month" : "Next week"} className={navButton}>
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
        <h2 className="m-0 min-w-0 text-base font-medium text-fg" aria-live="polite">
          {formatCalendarTitle(view, anchor)}
        </h2>
        <Link
          href={link({ date: null })}
          className="inline-flex h-8 items-center rounded-control border border-line px-3 text-[13px] text-fg-2 hover:border-line-strong hover:text-fg"
        >
          Today
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <nav aria-label="Whose tasks" className="flex rounded-control bg-neutral-tint p-0.5">
            <Link href={link({ all: false })} aria-current={!all ? "true" : undefined} className={segmentClass(!all)}>
              Mine
            </Link>
            <Link href={link({ all: true })} aria-current={all ? "true" : undefined} className={segmentClass(all)}>
              Everyone
            </Link>
          </nav>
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
              "grid min-h-0 flex-1 grid-cols-1 gap-px overflow-y-auto rounded-control border border-line bg-line @min-[760px]:grid-cols-7 @min-[760px]:border-t-0 @min-[760px]:rounded-t-none",
              view === "month" ? "@min-[760px]:auto-rows-[minmax(104px,1fr)]" : "@min-[760px]:auto-rows-[minmax(320px,1fr)]",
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
              />
            ))}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>{dragging ? <Chip task={dragging} overlay /> : null}</DragOverlay>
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
}: {
  day: string;
  today: string;
  outside: boolean;
  tasks: CalendarTask[];
  view: CalendarView;
  selectedTaskUuid: string | null;
  openHref: (taskUuid: string) => string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const isToday = day === today;
  const dayNumber = Number(day.slice(8));
  // The weekday and month are written out where the column header is not there (narrow screens).
  const label = `${WEEKDAY_NAMES[(weekdayOf(day) + 6) % 7]}, ${formatShortDate(day)}`;
  const past = daysBetween(today, day) < 0;
  return (
    <section
      ref={setNodeRef}
      aria-label={label}
      data-calendar-today={isToday ? "" : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-1 bg-s0 p-1.5",
        outside && "bg-s1",
        isOver && "bg-accent-tint",
        // On a narrow screen the month lists only the days that have something due, plus today.
        view === "month" && tasks.length === 0 && !isToday && "@max-[759px]:hidden",
      )}
    >
      <div className="flex items-center gap-2 px-1">
        <span
          className={cn(
            "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs",
            isToday ? "bg-accent font-medium text-accent-fg" : outside ? "text-fg-3" : past ? "text-fg-3" : "text-fg-2",
          )}
        >
          {dayNumber === 1 && view === "month" ? formatShortDate(day) : dayNumber}
        </span>
        <span className="text-xs text-fg-3 @min-[760px]:hidden">{label}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {tasks.map((task) => (
          <li key={task.uuid}>
            <DraggableChip task={task} href={openHref(task.uuid)} selected={task.uuid === selectedTaskUuid} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function DraggableChip({ task, href, selected }: { task: CalendarTask; href: string; selected: boolean }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: task.uuid });
  return (
    <div ref={setNodeRef} {...listeners} className={cn("touch-manipulation", isDragging && "opacity-40")}>
      <Chip task={task} href={href} selected={selected} />
    </div>
  );
}

function Chip({ task, href, selected = false, overlay = false }: { task: CalendarTask; href?: string; selected?: boolean; overlay?: boolean }) {
  const className = cn(
    "flex min-h-7 w-full min-w-0 items-center gap-1.5 rounded-control border border-line bg-s1 px-2 py-1 text-[13px] text-fg no-underline",
    selected ? "border-accent bg-accent-tint" : "hover:border-line-strong",
    overlay && "shadow-md",
    task.done && "text-fg-3",
  );
  const content = (
    <>
      <PriorityFlag priority={task.priority} size={12} className="flex-none" />
      <span className={cn("min-w-0 flex-1 truncate", task.done && "line-through")}>{task.title}</span>
      <span className="flex-none font-mono text-[11px] text-fg-3 @max-[1100px]:hidden">{task.key}</span>
    </>
  );
  return href ? (
    <Link href={href} scroll={false} draggable={false} title={`${task.key} · ${task.project.name}`} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
