import { ChevronRight } from "lucide-react";
import { AssigneeAvatars } from "./assignee-avatars";
import { RepeatMark } from "./repeat-mark";
import { DueChip } from "@/components/ui/due-chip";
import { LabelChips } from "@/components/ui/label-chip";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { PhaseTag } from "@/features/phases/phase-meta";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";
import type { TaskRow } from "@/server/tasks/queries";

/**
 * The look of one Board card: title, then key, priority and subtask progress on the left and
 * due date and assignee on the right. Done cards are muted, Canceled ones struck through.
 * Used for the card in its column and for the copy that follows the pointer while dragging.
 */
export function BoardCard({
  task,
  phaseName,
  category,
  today,
  selected = false,
  className,
}: {
  task: TaskRow;
  /** The task's phase, shown under its labels. */
  phaseName?: string;
  category: StatusCategory;
  today: string;
  selected?: boolean;
  className?: string;
}) {
  const closed = category === "done" || category === "canceled";
  return (
    <div
      className={cn(
        "rounded-card border bg-s1 p-3.5 text-left transition-colors",
        selected ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong",
        className,
      )}
    >
      <p className={cn("text-sm leading-snug font-medium text-fg [overflow-wrap:anywhere]", closed && "text-fg-2", category === "canceled" && "line-through")}>
        {task.title}
      </p>
      <LabelChips labels={task.labels} max={3} className="mt-2 flex-wrap" />
      {phaseName && <PhaseTag name={phaseName} className="mt-2 flex" />}
      {/* Wraps instead of overflowing: on a crowded card the due date and people drop to their own line, right-aligned. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="flex-none whitespace-nowrap font-mono text-xs text-fg-3">{task.key}</span>
        <PriorityFlag priority={task.priority} />
        {task.subtaskTotal > 0 && (
          <span
            className="inline-flex items-center gap-0.5 rounded-md bg-neutral-tint px-1.5 py-0.5 text-xs text-fg-2"
            title={`${task.subtaskDone} of ${task.subtaskTotal} subtasks done`}
          >
            <ChevronRight size={12} strokeWidth={1.75} aria-hidden="true" />
            {task.subtaskDone}/{task.subtaskTotal}
          </span>
        )}
        <span className="ml-auto flex flex-none items-center gap-2">
          {!closed && <RepeatMark rule={task.recurrence} due={task.dueDate} />}
          {task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}
          <AssigneeAvatars people={task.assignees} size={22} />
        </span>
      </div>
    </div>
  );
}
