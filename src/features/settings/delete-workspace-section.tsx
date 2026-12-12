"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { deleteWorkspaceAction } from "./actions";
import { safe } from "@/lib/safe-action";

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** The Owner's "Delete Workspace" section: says what happens, and asks for the Workspace's name before it does it. */
export function DeleteWorkspaceSection({ name, memberCount }: { name: string; memberCount: number }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const others = memberCount - 1;

  function remove() {
    setError(null);
    startTransition(async () => {
      // On success the action redirects to the start page; only a failure comes back here.
      const result = await safe(deleteWorkspaceAction)(typed);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <section aria-labelledby="workspace-delete" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="workspace-delete" className="m-0 text-[13px] font-medium text-fg">
        Delete Workspace
      </h2>
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="m-0 text-[13px] text-fg-2">
          Deleting this Workspace hides all its projects, tasks and comments from everyone in it, right away. You can restore it for 30 days from “Recently deleted Workspaces” in the
          Workspace menu; after that it is erased for good.
        </p>
        <Button
          variant="danger"
          onClick={() => {
            setTyped("");
            setError(null);
            setOpen(true);
          }}
        >
          Delete Workspace
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete “{name}”?</DialogTitle>
          <DialogDescription className="mt-1.5">
            {others > 0
              ? `${others === 1 ? "The 1 other person" : `The ${others} other people`} in it will lose access immediately.`
              : "No one else is in it."}{" "}
            You can restore it for 30 days.
          </DialogDescription>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (tidy(typed) === tidy(name)) remove();
            }}
          >
            <TextField
              label={`Type “${name}” to confirm`}
              value={typed}
              maxLength={500}
              autoComplete="off"
              spellCheck={false}
              error={error ?? undefined}
              onChange={(event) => setTyped(event.target.value)}
            />
            <div className="mt-4 flex justify-end gap-2">
              <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
              <Button variant="danger" type="submit" disabled={pending || tidy(typed) !== tidy(name)}>
                Delete Workspace
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
