"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuSubContent, MenuSubTrigger } from "@/components/ui/menu";
import { addDays } from "@/lib/dates";
import { safe } from "@/lib/safe-action";
import { priorities, priorityLabel, type Priority } from "@/lib/task-fields";
import { restoreTaskAction } from "@/features/trash/actions";
import { useToast } from "@/features/shell/toast";
import { nextWeek } from "./task-property-pills";
import { deleteTaskAction, duplicateTaskAction, updateTaskAction } from "./actions";
import type { TaskRow } from "@/server/tasks/queries";

/**
 * The right-click menu for List rows and Board cards: open, set the priority or the due date, copy the link, duplicate and
 * delete (with Undo). One listener serves the whole view: it looks for the nearest element carrying `data-task-uuid`.
 * Mouse only (a long press on a touch screen drags instead), and Shift + right-click still gives the browser's own menu.
 */
export function TaskContextMenu({ projectUuid, tasks, today, hrefBase }: { projectUuid: string; tasks: TaskRow[]; today: string; hrefBase: string }) {
  const router = useRouter();
  const showToast = useToast();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<TaskRow | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const tasksRef = useRef(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    function onContextMenu(event: MouseEvent) {
      if (event.shiftKey || !window.matchMedia("(pointer: fine)").matches) return;
      const element = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-task-uuid]");
      const task = element && tasksRef.current.find((t) => t.uuid === element.dataset.taskUuid);
      if (!element || !task) return;
      event.preventDefault();
      // The context-menu key has no pointer position: open next to the row instead.
      if (event.clientX === 0 && event.clientY === 0) {
        const box = element.getBoundingClientRect();
        point.current = { x: box.left + 24, y: box.top + box.height / 2 };
      } else {
        point.current = { x: event.clientX, y: event.clientY };
      }
      setTarget(task);
      setOpen(true);
    }
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  if (!target) return null;
  const task = target;
  const href = `${hrefBase}${task.uuid}`;

  function change(patch: { priority?: Priority; dueDate?: string | null }) {
    startTransition(async () => {
      const result = await safe(updateTaskAction)(projectUuid, task.uuid, patch);
      if (!result.ok) showToast({ message: result.error });
    });
  }

  const due = [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Next week", date: nextWeek(today) },
  ];

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuContent anchor={{ getBoundingClientRect: () => DOMRect.fromRect({ x: point.current.x, y: point.current.y, width: 0, height: 0 }) }}>
        <MenuItem onClick={() => router.push(href, { scroll: false })}>Open</MenuItem>
        <MenuItem onClick={() => window.open(href, "_blank", "noopener")}>
          Open in new tab
          <ExternalLink size={13} strokeWidth={1.75} className="ml-auto text-fg-3" aria-hidden="true" />
        </MenuItem>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger>Priority</MenuSubTrigger>
          <MenuSubContent>
            <MenuRadioGroup value={task.priority} onValueChange={(priority: Priority) => change({ priority })}>
              {[...priorities].reverse().map((priority) => (
                <MenuRadioItem key={priority} value={priority}>
                  {priorityLabel[priority]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuSubContent>
        </MenuSub>
        <MenuSub>
          <MenuSubTrigger>Due date</MenuSubTrigger>
          <MenuSubContent>
            {due.map((d) => (
              <MenuItem key={d.label} onClick={() => change({ dueDate: d.date })}>
                {d.label}
              </MenuItem>
            ))}
            {task.dueDate && <MenuItem onClick={() => change({ dueDate: null })}>No date</MenuItem>}
          </MenuSubContent>
        </MenuSub>
        <MenuSeparator />
        <MenuItem
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectUuid}?task=${task.uuid}`);
              showToast({ message: "Link copied" });
            } catch {
              showToast({ message: "Could not copy the link. Copy it from the address bar instead." });
            }
          }}
        >
          Copy link
        </MenuItem>
        {!task.parentUuid && (
          <MenuItem
            onClick={() =>
              startTransition(async () => {
                const result = await safe(duplicateTaskAction)(projectUuid, task.uuid);
                if (!result.ok) return showToast({ message: result.error });
                showToast({ message: `Created ${result.key} as a copy`, actionLabel: "Open", onAction: () => router.push(`${hrefBase}${result.uuid}`, { scroll: false }) });
              })
            }
          >
            Duplicate task
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          destructive
          onClick={() =>
            startTransition(async () => {
              const result = await safe(deleteTaskAction)(projectUuid, task.uuid);
              if (!result.ok) return showToast({ message: result.error });
              showToast({
                message: task.parentUuid ? "Subtask deleted" : "Task deleted",
                actionLabel: "Undo",
                onAction: async () => {
                  const restored = await safe(restoreTaskAction)(task.uuid);
                  return restored.ok ? null : restored.error;
                },
              });
            })
          }
        >
          Delete task
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
