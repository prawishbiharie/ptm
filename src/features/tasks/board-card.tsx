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
 * The look of one Board card, always the same size: title (two lines at most), labels and phase, then key, priority and
 * subtask progress on the left and due date and assignee on the right. Done cards are muted, Canceled ones struck through.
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
  /** The task's phase, shown beside its labels. */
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
        // Every card is the same height: two lines for the title, one for labels and phase, one for the details. Longer
        // titles are cut at two lines (the full title is in the tooltip and the panel).
        "flex h-[124px] flex-col gap-2 overflow-hidden rounded-card border bg-s1 p-3 text-left transition-colors",
        selected ? "border-accent ring-1 ring-accent" : "border-line hover:border-line-strong",
        className,
      )}
    >
      <p
        title={task.title}
        className={cn("m-0 line-clamp-2 h-10 text-sm leading-5 font-medium text-fg [overflow-wrap:anywhere]", closed && "text-fg-2", category === "canceled" && "line-through")}
      >
        {task.title}
      </p>
      <div className="flex h-5 flex-none items-center gap-2 overflow-hidden">
        <LabelChips labels={task.labels} max={2} chipClassName="max-w-[5rem]" className="flex-none" />
        {phaseName && <PhaseTag name={phaseName} className="min-w-0 flex-1" />}
      </div>
      <div className="mt-auto flex h-6 flex-none items-center gap-2 overflow-hidden">
        <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <span className="flex-none whitespace-nowrap font-mono text-xs text-fg-3">{task.key}</span>
          <PriorityFlag priority={task.priority} />
          {task.subtaskTotal > 0 && (
            <span
              className="inline-flex flex-none items-center gap-0.5 rounded-md bg-neutral-tint px-1.5 py-0.5 text-xs text-fg-2"
              title={`${task.subtaskDone} of ${task.subtaskTotal} subtasks done`}
            >
              <ChevronRight size={12} strokeWidth={1.75} aria-hidden="true" />
              {task.subtaskDone}/{task.subtaskTotal}
            </span>
          )}
        </span>
        <span className="flex flex-none items-center gap-2">
          {!closed && <RepeatMark rule={task.recurrence} due={task.dueDate} />}
          {task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}
          <AssigneeAvatars people={task.assignees} size={22} />
        </span>
      </div>
    </div>
  );
}
