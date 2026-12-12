"use client";

import { markPanelPending } from "@/features/tasks/panel-pending";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { AssigneeAvatars } from "./assignee-avatars";
import { RepeatMark } from "./repeat-mark";
import { DueChip } from "@/components/ui/due-chip";
import { LabelChips } from "@/components/ui/label-chip";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { PhaseTag } from "@/features/phases/phase-meta";
import { SwipeRow } from "@/components/ui/swipe-row";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";
import type { TaskRow as Task } from "@/server/tasks/queries";

/** One task in the List view: completion checkbox, key, title, then the quiet details on the right. */
export function TaskRow({
  task,
  phaseName,
  category,
  today,
  href,
  selected,
  expanded,
  onToggleExpanded,
  onToggleDone,
  itemProps,
}: {
  task: Task;
  /** The task's phase, shown under the title (left out when the List is grouped by phase). */
  phaseName?: string;
  category: StatusCategory;
  today: string;
  /** Props for the row's `li` (the List adds drag-and-drop here). */
  itemProps?: React.ComponentProps<"li">;
  /** Opens the task in the side panel. */
  href: string;
  selected: boolean;
  /** Whether the subtasks are shown under this row. */
  expanded: boolean;
  onToggleExpanded: () => void;
  onToggleDone: (done: boolean) => void;
}) {
  const done = category === "done";
  const canceled = category === "canceled";
  const closed = done || canceled;

  const subtaskToggle =
    task.subtaskTotal > 0 ? (
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={`${expanded ? "Hide" : "Show"} subtasks of ${task.title}`}
        title={`${task.subtaskDone} of ${task.subtaskTotal} subtasks done`}
        onClick={onToggleExpanded}
        className="relative z-10 inline-flex flex-none items-center gap-0.5 rounded-md bg-neutral-tint px-1.5 py-0.5 text-xs text-fg-2 hover:text-fg"
      >
        {expanded ? <ChevronDown size={12} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={12} strokeWidth={1.75} aria-hidden="true" />}
        {task.subtaskDone}/{task.subtaskTotal}
      </button>
    ) : null;

  return (
    <SwipeRow
      done={done}
      onSwipe={() => onToggleDone(!done)}
      itemProps={itemProps}
      className={cn("group relative flex items-center gap-3 rounded-control px-2 md:h-9 max-md:min-h-11", selected ? "bg-accent-tint" : "hover:bg-hover")}
    >
      <button
        type="button"
        aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        title={done ? "Reopen" : "Complete"}
        onClick={() => onToggleDone(!done)}
        className="relative z-10 -m-1 flex size-8 flex-none items-center justify-center rounded-full max-md:-m-1.5 max-md:size-11"
      >
        <StatusGlyph category={category} size={18} />
      </button>
      <span className="w-16 flex-none truncate font-mono text-xs text-fg-3 @max-[560px]/list:hidden">{task.key}</span>
      {/* From 768 px up a row is one line of the same height, whatever it carries: the title truncates and the details sit in
          fixed columns on the right (labels and the phase drop out as the list narrows; the task panel shows them). On a phone
          the title sits above its details, which wrap. */}
      <div className="flex min-w-0 flex-1 items-center gap-3 max-md:flex-col max-md:items-start max-md:gap-0.5 max-md:py-1.5">
        <div className="flex min-w-0 flex-1 flex-col max-md:max-w-full max-md:flex-none">
          <Link
            href={href}
            scroll={false}
            onClick={selected ? undefined : markPanelPending}
            aria-current={selected ? "true" : undefined}
            className={cn(
              "min-w-0 flex-1 truncate text-sm text-fg outline-none after:absolute after:inset-0 after:rounded-control focus-visible:after:outline-2 focus-visible:after:outline-accent max-md:max-w-full max-md:flex-none max-md:text-[15px]",
              closed && "text-fg-3",
              (done || canceled) && "line-through",
            )}
          >
            {task.title}
          </Link>
          <LabelChips labels={task.labels} max={3} className="mt-0.5 pb-0.5 md:hidden" />
          {phaseName && <PhaseTag name={phaseName} className="pb-0.5 md:hidden" />}
        </div>

        {/* Desktop: fixed columns. */}
        <div className="flex flex-none items-center gap-3 max-md:hidden">
          {subtaskToggle}
          <LabelChips labels={task.labels} max={2} chipClassName="max-w-[6.5rem]" className="@max-[900px]/list:hidden" />
          <LabelChips labels={task.labels} max={1} chipClassName="max-w-[6.5rem]" className="hidden @max-[900px]/list:flex @max-[640px]/list:hidden" />
          {phaseName && <PhaseTag name={phaseName} className="max-w-28 @max-[900px]/list:hidden" />}
          <span className="flex w-4 flex-none justify-center">
            <PriorityFlag priority={task.priority} />
          </span>
          <span className="flex w-4 flex-none justify-center">{!closed && <RepeatMark rule={task.recurrence} due={task.dueDate} />}</span>
          <span className="flex w-[84px] flex-none justify-end">{task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}</span>
        </div>

        {/* Phone: the details under the title. */}
        <div className="flex flex-none items-center gap-2.5 empty:hidden md:hidden">
          {subtaskToggle}
          <PriorityFlag priority={task.priority} />
          {!closed && <RepeatMark rule={task.recurrence} due={task.dueDate} />}
          {task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}
        </div>
      </div>
      <AssigneeAvatars people={task.assignees} size={24} />
    </SwipeRow>
  );
}

/** One subtask in the List view, indented under its parent: checkbox, key, title, due date, assignee. */
export function SubtaskRow({
  task,
  category,
  today,
  href,
  selected,
  onToggleDone,
}: {
  task: Task;
  category: StatusCategory;
  today: string;
  href: string;
  selected: boolean;
  onToggleDone: (done: boolean) => void;
}) {
  const done = category === "done";
  const closed = done || category === "canceled";

  return (
    <SwipeRow done={done} onSwipe={() => onToggleDone(!done)} className={cn("group relative flex items-center gap-3 rounded-control py-0.5 pr-2 pl-9 md:h-8 max-md:min-h-10", selected ? "bg-accent-tint" : "hover:bg-hover")}>
      <button
        type="button"
        aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        title={done ? "Reopen" : "Complete"}
        onClick={() => onToggleDone(!done)}
        className="relative z-10 -m-1 flex size-8 flex-none items-center justify-center rounded-full max-md:-m-1.5 max-md:size-11"
      >
        <StatusGlyph category={category} size={16} />
      </button>
      <span className="w-16 flex-none truncate font-mono text-xs text-fg-3 @max-[560px]/list:hidden">{task.key}</span>
      <Link
        href={href}
        scroll={false}
        onClick={selected ? undefined : markPanelPending}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "min-w-0 flex-1 truncate text-sm text-fg outline-none after:absolute after:inset-0 after:rounded-control focus-visible:after:outline-2 focus-visible:after:outline-accent",
          closed && "text-fg-3 line-through",
        )}
      >
        {task.title}
      </Link>
      {/* The same columns as a task row, so the due dates line up under their parent's. */}
      <span className="w-4 flex-none max-md:hidden" aria-hidden="true" />
      <span className="flex w-4 flex-none justify-center">{!closed && <RepeatMark rule={task.recurrence} due={task.dueDate} />}</span>
      <span className="flex w-[84px] flex-none justify-end max-md:w-auto">{task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}</span>
      <AssigneeAvatars people={task.assignees} size={24} />
    </SwipeRow>
  );
}
