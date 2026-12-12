"use client";

import { markPanelPending } from "@/features/tasks/panel-pending";
import { useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { AssigneeAvatars } from "./assignee-avatars";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";
import type { TaskRow } from "@/server/tasks/queries";
import { createSubtaskAction } from "./actions";
import { safe } from "@/lib/safe-action";

/**
 * The "Subtasks" block of the task panel: a count with a progress bar, one row per subtask
 * (complete button, title that opens the subtask, assignee) and an always-ready "Add a subtask" field.
 * Enter adds the subtask and keeps the field open for the next one.
 */
export function SubtasksSection({
  projectUuid,
  parentUuid,
  subtasks,
  categoryOf,
  taskHrefBase,
  onToggleDone,
}: {
  projectUuid: string;
  parentUuid: string;
  subtasks: TaskRow[];
  categoryOf: (statusUuid: string) => StatusCategory;
  /** The panel link of a task is this followed by its id. */
  taskHrefBase: string;
  onToggleDone: (subtask: TaskRow, done: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const done = subtasks.filter((t) => categoryOf(t.statusUuid) === "done").length;

  async function add() {
    const title = draft.trim();
    if (!title || busy.current) return;
    busy.current = true;
    setError(null);
    const result = await safe(createSubtaskAction)(projectUuid, parentUuid, title);
    busy.current = false;
    if (result.ok) setDraft("");
    else setError(result.error);
  }

  return (
    <section aria-label="Subtasks" className="mt-6">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[13px] font-medium text-fg">Subtasks</h2>
        {subtasks.length > 0 && (
          <span className="text-xs text-fg-3">
            {done} of {subtasks.length}
          </span>
        )}
      </div>
      {subtasks.length > 0 && (
        <div
          role="progressbar"
          aria-label="Subtasks done"
          aria-valuemin={0}
          aria-valuemax={subtasks.length}
          aria-valuenow={done}
          className="mt-2 h-1 overflow-hidden rounded-full bg-neutral-tint"
        >
          <div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${(done / subtasks.length) * 100}%` }} />
        </div>
      )}

      <ul className="m-0 mt-2 list-none p-0">
        {subtasks.map((subtask) => {
          const category = categoryOf(subtask.statusUuid);
          const isDone = category === "done";
          const closed = isDone || category === "canceled";
          return (
            <li key={subtask.uuid} className="group relative -mx-2 flex min-h-9 items-center gap-2 rounded-control px-2 hover:bg-hover">
              <button
                type="button"
                aria-label={isDone ? `Reopen ${subtask.title}` : `Complete ${subtask.title}`}
                title={isDone ? "Reopen" : "Complete"}
                onClick={() => onToggleDone(subtask, !isDone)}
                className="relative z-10 -m-1 flex size-7 flex-none items-center justify-center rounded-full"
              >
                <StatusGlyph category={category} size={16} />
              </button>
              <Link
                href={`${taskHrefBase}${subtask.uuid}`}
                scroll={false}
                onClick={markPanelPending}
                className={cn(
                  "min-w-0 flex-1 truncate text-sm text-fg outline-none after:absolute after:inset-0 after:rounded-control focus-visible:after:outline-2 focus-visible:after:outline-accent",
                  closed && "text-fg-3 line-through",
                )}
              >
                {subtask.title}
              </Link>
              <AssigneeAvatars people={subtask.assignees} size={20} max={2} />
            </li>
          );
        })}
      </ul>

      <label className="-mx-2 mt-0.5 flex min-h-9 items-center gap-2 rounded-control px-2 text-fg-3 focus-within:bg-hover hover:bg-hover">
        <Plus size={16} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
        <input
          type="text"
          value={draft}
          maxLength={500}
          placeholder="Add a subtask"
          aria-label="Add a subtask"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void add();
            } else if (event.key === "Escape") {
              // Clears the field, or leaves it when empty; Escape outside a field then closes the panel.
              event.preventDefault();
              if (draft) setDraft("");
              else event.currentTarget.blur();
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3"
        />
      </label>
      <p role="status" className="mt-1 min-h-4 text-xs text-danger-text">
        {error}
      </p>
    </section>
  );
}
