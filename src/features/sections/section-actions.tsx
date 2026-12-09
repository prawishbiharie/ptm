"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { MAX_SECTION_NAME_LENGTH, type SectionSummary } from "@/lib/sections";
import { deleteSectionAction, moveSectionAction, renameSectionAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** The "…" menu on a section's heading in the List: rename, move up or down, delete. */
export function SectionActions({
  projectUuid,
  section,
  canMoveUp,
  canMoveDown,
}: {
  projectUuid: string;
  section: SectionSummary;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [name, setName] = useState(section.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function move(direction: "up" | "down") {
    startTransition(async () => {
      await safe(moveSectionAction)(projectUuid, section.uuid, direction);
    });
  }

  function rename() {
    startTransition(async () => {
      const result = await safe(renameSectionAction)(projectUuid, section.uuid, name);
      if (result.ok) setRenaming(false);
      else setError(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      await safe(deleteSectionAction)(projectUuid, section.uuid);
      setConfirmingDelete(false);
    });
  }

  return (
    <>
      <Menu>
        <MenuTrigger render={<IconButton label={`Actions for section ${section.name}`} />}>
          <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem
            onClick={() => {
              setName(section.name);
              setError(null);
              setRenaming(true);
            }}
          >
            Rename
          </MenuItem>
          <MenuItem disabled={!canMoveUp || pending} onClick={() => move("up")}>
            Move up
          </MenuItem>
          <MenuItem disabled={!canMoveDown || pending} onClick={() => move("down")}>
            Move down
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onClick={() => setConfirmingDelete(true)}>
            Delete section
          </MenuItem>
        </MenuContent>
      </Menu>

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Rename section</DialogTitle>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              rename();
            }}
          >
            <input
              autoFocus
              value={name}
              maxLength={MAX_SECTION_NAME_LENGTH}
              onChange={(event) => setName(event.target.value)}
              aria-label="Section name"
              className="h-10 w-full rounded-control border border-line-strong bg-transparent px-3 text-sm text-fg outline-none focus:border-accent focus:ring-[3px] focus:ring-accent-tint"
            />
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

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete this section?</DialogTitle>
          <DialogDescription className="mt-1.5">
            “{section.name}” will be removed. Its tasks stay in the project, with no section.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={remove} disabled={pending}>
              Delete section
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
