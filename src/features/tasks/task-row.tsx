"use client";

import { ChevronRight } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { DueChip } from "@/components/ui/due-chip";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";
import type { TaskRow as Task } from "@/server/tasks/queries";

/** One task in the List view: completion checkbox, key, title, then the quiet details on the right. */
export function TaskRow({
  task,
  category,
  today,
  onToggleDone,
}: {
  task: Task;
  category: StatusCategory;
  today: string;
  onToggleDone: (done: boolean) => void;
}) {
  const done = category === "done";
  const canceled = category === "canceled";
  const closed = done || canceled;

  return (
    <li className="group flex min-h-11 items-center gap-3 rounded-control px-2 hover:bg-hover">
      <button
        type="button"
        aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
        title={done ? "Reopen" : "Complete"}
        onClick={() => onToggleDone(!done)}
        className="-m-1 flex size-8 flex-none items-center justify-center rounded-full"
      >
        <StatusGlyph category={category} size={18} />
      </button>
      <span className="w-16 flex-none truncate font-mono text-xs text-fg-3 @max-[560px]:hidden">{task.key}</span>
      <span className={cn("min-w-0 flex-1 truncate text-sm text-fg", closed && "text-fg-3", canceled && "line-through", done && "line-through")}>
        {task.title}
      </span>
      {task.subtaskTotal > 0 && (
        <span
          className="inline-flex flex-none items-center gap-0.5 rounded-md bg-neutral-tint px-1.5 py-0.5 text-xs text-fg-2"
          title={`${task.subtaskDone} of ${task.subtaskTotal} subtasks done`}
        >
          <ChevronRight size={12} strokeWidth={1.75} aria-hidden="true" />
          {task.subtaskDone}/{task.subtaskTotal}
        </span>
      )}
      <PriorityFlag priority={task.priority} />
      {task.dueDate && !closed && <DueChip date={task.dueDate} today={today} />}
      <Avatar name={task.assignee?.name ?? null} id={task.assignee?.uuid} size={24} />
    </li>
  );
}
