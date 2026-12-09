"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { MAX_WORKSPACE_NAME_LENGTH } from "@/lib/roles";
import { createWorkspaceAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** "Create Workspace": a name, then you land in the new, empty Workspace as its Owner. */
export function CreateWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-5">{open && <CreateWorkspaceForm />}</DialogContent>
    </Dialog>
  );
}

function CreateWorkspaceForm() {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      // On success the action redirects into the new Workspace; it only returns when something went wrong.
      const result = await safe(createWorkspaceAction)(name);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogTitle>Create a Workspace</DialogTitle>
      <DialogDescription className="mt-1.5">
        A separate space with its own projects, people and settings, for example one for work and one for personal tasks. You will be its Owner.
      </DialogDescription>
      <TextField
        label="Workspace name"
        value={name}
        maxLength={MAX_WORKSPACE_NAME_LENGTH}
        autoComplete="off"
        autoFocus
        placeholder="Personal"
        error={error}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
        className="mt-4"
      />
      <div className="mt-5 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || !name.trim()}>
          {pending ? "Creating…" : "Create Workspace"}
        </Button>
      </div>
    </form>
  );
}
