"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { StatusCategory } from "@/lib/task-fields";
import type { StatusSummary, TaskRow as Task } from "@/server/tasks/queries";
import { setTaskDoneAction } from "./actions";
import { TaskRow } from "./task-row";
import { useToday } from "./use-today";

type Change = { taskUuid: string; statusUuid: string };

/**
 * The List view: tasks grouped by status in workflow order. Empty groups are hidden; Done and
 * Canceled start collapsed so the list stays about what is still open.
 * Completing a task moves it right away and syncs with the server in the background.
 */
export function TaskList({
  projectUuid,
  statuses,
  tasks,
  serverToday,
  selectedTaskUuid,
}: {
  projectUuid: string;
  statuses: StatusSummary[];
  tasks: Task[];
  /** The server's date, used for the first paint; the browser's own date takes over right after. */
  serverToday: string;
  /** The task open in the side panel, if any. */
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const [, startTransition] = useTransition();
  const [shown, applyChange] = useOptimistic(tasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid)),
  );

  const firstDone = statuses.find((s) => s.category === "done");
  const defaultStatus = statuses.find((s) => s.isDefault);

  function toggleDone(task: Task, done: boolean) {
    const target = done ? firstDone : defaultStatus;
    if (!target) return;
    startTransition(async () => {
      applyChange({ taskUuid: task.uuid, statusUuid: target.uuid });
      await setTaskDoneAction(projectUuid, task.uuid, done);
    });
  }

  function toggleGroup(uuid: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(uuid)) next.add(uuid);
      return next;
    });
  }

  const categoryOf = new Map<string, StatusCategory>(statuses.map((s) => [s.uuid, s.category]));

  return (
    <div className="mx-auto w-full max-w-[1000px] px-8 pt-4 pb-16 @max-[600px]:px-3">
      {statuses.map((status) => {
        const group = shown.filter((t) => t.statusUuid === status.uuid);
        if (group.length === 0) return null;
        const isCollapsed = collapsed.has(status.uuid);
        const Chevron = isCollapsed ? ChevronRight : ChevronDown;
        return (
          <section key={status.uuid} className="mb-4">
            <h2 className="m-0">
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleGroup(status.uuid)}
                className="flex h-9 w-full items-center gap-2 rounded-control px-2 text-left text-[13px] font-medium text-fg hover:bg-hover"
              >
                <Chevron size={14} strokeWidth={1.75} className="text-fg-3" aria-hidden="true" />
                {status.name}
                <span className="font-normal text-fg-3">{group.length}</span>
              </button>
            </h2>
            {!isCollapsed && (
              <ul className="m-0 list-none p-0">
                {group.map((task) => (
                  <TaskRow
                    key={task.uuid}
                    task={task}
                    category={categoryOf.get(task.statusUuid) ?? "not_started"}
                    today={today}
                    href={`/projects/${projectUuid}?task=${task.uuid}`}
                    selected={task.uuid === selectedTaskUuid}
                    onToggleDone={(done) => toggleDone(task, done)}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
