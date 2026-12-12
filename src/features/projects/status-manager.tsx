"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { StatusGlyph, statusCategoryLabel } from "@/components/ui/status-glyph";
import { MAX_STATUS_NAME_LENGTH, type SettingsResult } from "@/lib/project-settings";
import { statusCategories, statusProgress, type StatusCategory } from "@/lib/task-fields";
import type { SettingsStatus } from "@/server/projects/settings";
import { addStatusAction, deleteStatusAction, moveStatusAction, renameStatusAction, setDefaultStatusAction } from "./settings-actions";
import { safe } from "@/lib/safe-action";

const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint";

const categoryHint: Record<StatusCategory, string> = {
  not_started: "Work that has not begun. The default status is one of these.",
  active: "Work that is underway.",
  done: "Finished. Tasks here count as done.",
  canceled: "Dropped. Tasks here count as closed, not done.",
};

function AddStatus({ projectUuid }: { projectUuid: string }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<StatusCategory>("active");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await safe(addStatusAction)(projectUuid, { name, category });
      if (result.ok) setName("");
      else setError(result.error);
    });
  }

  return (
    <form
      className="mt-5 rounded-card border border-line bg-s1 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor="new-status" className="text-[13px] font-medium text-fg">
        New status
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="new-status"
          value={name}
          maxLength={MAX_STATUS_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          placeholder="In review, Blocked…"
          autoComplete="off"
          className={`${inputClass} min-w-[10rem] flex-1`}
        />
        <select
          aria-label="Category"
          value={category}
          onChange={(event) => setCategory(event.target.value as StatusCategory)}
          className={`${inputClass} w-auto`}
        >
          {statusCategories.map((c) => (
            <option key={c} value={c}>
              {statusCategoryLabel[c]}
            </option>
          ))}
        </select>
        <Button variant="primary" size="lg" type="submit" disabled={pending || name.trim() === ""}>
          Add status
        </Button>
      </div>
      <p className="mt-2 text-xs text-fg-3">{categoryHint[category]} A status keeps its category once it is added.</p>
      <p role="status" className="mt-1 min-h-4 text-xs text-danger-text">
        {error}
      </p>
    </form>
  );
}

function StatusRow({
  projectUuid,
  status,
  all,
  index,
  canEdit,
}: {
  projectUuid: string;
  status: SettingsStatus;
  all: SettingsStatus[];
  index: number;
  canEdit: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(status.name);
  const alternatives = all.filter((s) => s.category === status.category && s.uuid !== status.uuid);
  const [moveTo, setMoveTo] = useState(alternatives[0]?.uuid ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<SettingsResult>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) after?.();
      else setError(result.error);
    });
  }

  const blocked = status.isDefault
    ? "This is the default status. Make another Not started status the default before deleting it."
    : alternatives.length === 0
      ? `A project needs at least one ${statusCategoryLabel[status.category]} status, so this one cannot be deleted. Add another first.`
      : null;
  const count = `${status.taskCount} ${status.taskCount === 1 ? "task" : "tasks"}`;
  const subtasks = status.subtaskCount > 0 ? ` and ${status.subtaskCount} ${status.subtaskCount === 1 ? "subtask" : "subtasks"}` : "";

  return (
    <li className="border-b border-line px-1 py-2.5 last:border-b-0">
      <div className="flex items-center gap-3">
        <StatusGlyph category={status.category} progress={statusProgress(all, status.uuid)} size={16} />
        <span className="min-w-0 truncate text-sm text-fg">{status.name}</span>
        {status.isDefault && (
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-fg-2" title="New tasks start here">
            Default
          </span>
        )}
        <span className="ml-auto flex-none text-[13px] text-fg-3 @max-[600px]:hidden">{statusCategoryLabel[status.category]}</span>
        <span className="flex-none text-right text-[13px] text-fg-2" title={subtasks ? `${count}${subtasks}` : undefined}>
          {count}
          {status.subtaskCount > 0 && <span className="text-fg-3"> + {status.subtaskCount} sub</span>}
        </span>
        {canEdit && (
          <Menu>
            <MenuTrigger render={<IconButton label={`Actions for status ${status.name}`} />}>
              <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem
                onClick={() => {
                  setName(status.name);
                  setError(null);
                  setRenaming(true);
                }}
              >
                Rename
              </MenuItem>
              <MenuItem disabled={index === 0} onClick={() => run(() => safe(moveStatusAction)(projectUuid, status.uuid, "up"))}>
                Move up
              </MenuItem>
              <MenuItem disabled={index === all.length - 1} onClick={() => run(() => safe(moveStatusAction)(projectUuid, status.uuid, "down"))}>
                Move down
              </MenuItem>
              {status.category === "not_started" && !status.isDefault && (
                <MenuItem onClick={() => run(() => safe(setDefaultStatusAction)(projectUuid, status.uuid))}>Make default</MenuItem>
              )}
              <MenuSeparator />
              <MenuItem
                destructive
                onClick={() => {
                  setError(null);
                  setMoveTo(alternatives[0]?.uuid ?? "");
                  setDeleting(true);
                }}
              >
                Delete status
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
      </div>
      {!renaming && !deleting && error && (
        <p role="status" className="mt-1 pl-7 text-xs text-danger-text">
          {error}
        </p>
      )}

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Rename status</DialogTitle>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              run(
                () => safe(renameStatusAction)(projectUuid, status.uuid, name),
                () => setRenaming(false),
              );
            }}
          >
            <input autoFocus value={name} maxLength={MAX_STATUS_NAME_LENGTH} onChange={(event) => setName(event.target.value)} aria-label="Status name" className={inputClass} />
            <p role="status" className="mt-1.5 min-h-4 text-xs text-danger-text">
              {error}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
              <Button variant="primary" type="submit" disabled={pending || name.trim() === ""}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>{blocked ? "Cannot delete this status" : `Delete “${status.name}”?`}</DialogTitle>
          <DialogDescription className="mt-1.5">
            {blocked ??
              (status.taskCount + status.subtaskCount > 0
                ? `${count}${subtasks} in this status will move to the status you pick, and stay ${status.category === "done" ? "done" : status.category === "canceled" ? "canceled" : "open"}.`
                : "No tasks are in this status. Any finished or removed tasks still using it move to the status you pick.")}
          </DialogDescription>
          {!blocked && (
            <div className="mt-3">
              <label htmlFor={`move-${status.uuid}`} className="text-[13px] font-medium text-fg">
                Move its tasks to
              </label>
              <select id={`move-${status.uuid}`} value={moveTo} onChange={(event) => setMoveTo(event.target.value)} className={`${inputClass} mt-1.5`}>
                {alternatives.map((s) => (
                  <option key={s.uuid} value={s.uuid}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
            {error}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>{blocked ? "Close" : "Cancel"}</DialogClose>
            {!blocked && (
              <Button
                variant="danger"
                disabled={pending || !moveTo}
                onClick={() =>
                  run(
                    () => safe(deleteStatusAction)(projectUuid, status.uuid, moveTo || null),
                    () => setDeleting(false),
                  )
                }
              >
                Delete status
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/** The project's statuses in workflow order: rename, reorder, choose the default, delete, and add new ones. */
export function StatusManager({ projectUuid, statuses, canEdit }: { projectUuid: string; statuses: SettingsStatus[]; canEdit: boolean }) {
  return (
    <div className="max-w-2xl">
      <ul className="m-0 list-none p-0">
        {statuses.map((status, index) => (
          <StatusRow key={status.uuid} projectUuid={projectUuid} status={status} all={statuses} index={index} canEdit={canEdit} />
        ))}
      </ul>
      {canEdit && <AddStatus projectUuid={projectUuid} />}
    </div>
  );
}
