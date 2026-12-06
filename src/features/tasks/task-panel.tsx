"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { RichText } from "@/lib/rich-text";
import type { Priority } from "@/lib/task-fields";
import type { StatusSummary, TaskRow } from "@/server/tasks/queries";
import { deleteTaskAction, updateTaskAction } from "./actions";
import { DescriptionField } from "./description-field";
import { AssigneePicker, DuePicker, PriorityPicker, StatusPicker, type Person } from "./task-property-pills";
import { useToday } from "./use-today";

type Patch = Partial<Pick<TaskRow, "title" | "priority" | "dueDate" | "statusUuid" | "assignee">>;

const iconButtonClass =
  "inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg";

/**
 * The right-hand panel (420px) for one task: key, an inline-editable title, and the Status,
 * Assignee, Due date and Priority pills. Each change shows at once and is saved in the background.
 */
export function TaskPanel({
  projectUuid,
  task,
  description,
  statuses,
  people,
  serverToday,
  closeHref,
}: {
  projectUuid: string;
  task: TaskRow;
  description: RichText | null;
  statuses: StatusSummary[];
  people: Person[];
  serverToday: string;
  closeHref: string;
}) {
  const router = useRouter();
  const today = useToday(serverToday);
  const [, startTransition] = useTransition();
  const [shown, applyPatch] = useOptimistic(task, (current, patch: Patch) => ({ ...current, ...patch }));
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, startDelete] = useTransition();

  // Escape closes the panel, unless a menu, popover or dialog is open (those take Escape first).
  // Listening in the capture phase means we look before they close themselves.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]')) return;
      router.push(closeHref, { scroll: false });
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [router, closeHref]);

  /** Shows `patch` at once, sends `send` to the server, and reports a failure. */
  function change(patch: Patch, send: Parameters<typeof updateTaskAction>[2]) {
    setError(null);
    startTransition(async () => {
      applyPatch(patch);
      const result = await updateTaskAction(projectUuid, task.uuid, send);
      if (!result.ok) setError(result.error);
    });
  }

  /** Saves the description in the background (it is typed in place, so there is nothing to show at once). */
  async function saveDescription(next: RichText | null) {
    const result = await updateTaskAction(projectUuid, task.uuid, { description: next });
    setError(result.ok ? null : result.error);
  }

  function remove() {
    startDelete(async () => {
      const result = await deleteTaskAction(projectUuid, task.uuid);
      if (!result.ok) {
        setError(result.error);
        setConfirmingDelete(false);
        return;
      }
      setConfirmingDelete(false);
      router.push(closeHref, { scroll: false });
    });
  }

  return (
    <aside aria-label="Task details" className="flex w-[420px] flex-none flex-col overflow-y-auto border-l border-line bg-s1 @max-[900px]:w-[360px]">
      <div className="flex items-center gap-1 px-5 pt-4">
        <span className="font-mono text-xs text-fg-3">{shown.key}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <Menu>
            <MenuTrigger className={iconButtonClass} aria-label="Task actions" title="Task actions">
              <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem destructive onClick={() => setConfirmingDelete(true)}>
                Delete task
              </MenuItem>
            </MenuContent>
          </Menu>
          <Link href={closeHref} scroll={false} aria-label="Close panel" title="Close (Esc)" className={iconButtonClass}>
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="px-5 pb-6">
        <TitleField
          key={task.uuid}
          value={shown.title}
          onSave={(title) => change({ title }, { title })}
        />

        <div className="mt-4 flex flex-wrap gap-2">
          <StatusPicker
            statuses={statuses}
            value={shown.statusUuid}
            onChange={(statusUuid) => change({ statusUuid }, { statusUuid })}
          />
          <AssigneePicker
            people={people}
            value={shown.assignee}
            onChange={(person) => change({ assignee: person }, { assigneeUuid: person?.uuid ?? null })}
          />
          <DuePicker value={shown.dueDate} today={today} onChange={(dueDate) => change({ dueDate }, { dueDate })} />
          <PriorityPicker value={shown.priority} onChange={(priority: Priority) => change({ priority }, { priority })} />
        </div>

        <DescriptionField initial={description} onSave={saveDescription} />

        <p role="status" className="mt-3 min-h-4 text-xs text-danger-text">
          {error}
        </p>
      </div>

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete this task?</DialogTitle>
          <DialogDescription className="mt-1.5">
            “{shown.title}” and its subtasks will be removed from the project.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={remove} disabled={deleting}>
              Delete task
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

/** The title as plain editable text: Enter or leaving the field saves, Escape puts the old title back. */
function TitleField({ value, onSave }: { value: string; onSave: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);

  function commit() {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const title = draft.trim();
    if (!title) return setDraft(value);
    if (title !== value) onSave(title);
    setDraft(title);
  }

  return (
    <textarea
      ref={ref}
      aria-label="Task title"
      rows={1}
      value={draft}
      maxLength={500}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          ref.current?.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancelled.current = true;
          setDraft(value);
          ref.current?.blur();
        }
      }}
      className="mt-1 block w-full resize-none rounded-control bg-transparent px-2 py-1 -mx-2 text-xl leading-snug font-medium text-fg outline-none [field-sizing:content] hover:bg-hover focus:bg-transparent focus:ring-2 focus:ring-accent-tint"
    />
  );
}
