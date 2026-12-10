"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { deleteProjectAction, setProjectArchivedAction } from "./settings-actions";
import { safe } from "@/lib/safe-action";

/** Archive (or restore) and delete, at the bottom of the settings page. */
export function ProjectDangerZone({
  projectUuid,
  name,
  projectKey,
  archived,
  canDelete,
}: {
  projectUuid: string;
  name: string;
  projectKey: string;
  archived: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [typedKey, setTypedKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function archive(next: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await safe(setProjectArchivedAction)(projectUuid, next);
      if (!result.ok) return setError(result.error);
      setConfirmingArchive(false);
      // An archived project is no longer in the lists, so leave it; a restored one opens again.
      router.push(next ? "/projects" : `/projects/${projectUuid}`);
    });
  }

  function remove() {
    setError(null);
    startTransition(async () => {
      const result = await safe(deleteProjectAction)(projectUuid, typedKey);
      if (!result.ok) return setError(result.error);
      setConfirmingDelete(false);
      router.push("/projects");
    });
  }

  return (
    <section aria-labelledby="project-danger" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="project-danger" className="m-0 text-[13px] font-medium text-fg">
        Archive and delete
      </h2>

      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="m-0 text-[13px] text-fg-2">
          {archived
            ? "This project is archived: it is out of the sidebar, lists, My Tasks and search. Restore it to use it again."
            : "Archiving takes the project out of the sidebar, lists, My Tasks and search. Nothing is deleted, and you can restore it from All projects."}
        </p>
        <Button variant="secondary" disabled={pending} onClick={() => (archived ? archive(false) : setConfirmingArchive(true))}>
          {archived ? "Restore project" : "Archive project"}
        </Button>
      </div>

      {canDelete && (
        <div className="mt-4 flex items-start justify-between gap-4">
          <p className="m-0 text-[13px] text-fg-2">Deleting removes the project and its tasks from view for everyone. It stays in the Trash for 30 days, then it is erased with all its tasks. Until then the key {projectKey} stays reserved.</p>
          <Button
            variant="danger"
            onClick={() => {
              setTypedKey("");
              setError(null);
              setConfirmingDelete(true);
            }}
          >
            Delete project
          </Button>
        </div>
      )}
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
        {!confirmingArchive && !confirmingDelete ? error : null}
      </p>

      <Dialog open={confirmingArchive} onOpenChange={setConfirmingArchive}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Archive “{name}”?</DialogTitle>
          <DialogDescription className="mt-1.5">
            It disappears from the sidebar, lists, My Tasks and search for everyone. Its tasks and history are kept, and you can restore it from All projects.
          </DialogDescription>
          <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
            {error}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="primary" onClick={() => archive(true)} disabled={pending}>
              Archive project
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete “{name}”?</DialogTitle>
          <DialogDescription className="mt-1.5">
            The project and all its tasks disappear for everyone. There is no way to undo this from the app. To confirm, type the project key{" "}
            <span className="font-mono text-fg">{projectKey}</span>.
          </DialogDescription>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (typedKey.trim().toUpperCase() === projectKey) remove();
            }}
          >
            <TextField label="Project key" value={typedKey} autoComplete="off" spellCheck={false} onChange={(event) => setTypedKey(event.target.value)} error={error ?? undefined} />
            <div className="mt-4 flex justify-end gap-2">
              <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
              <Button variant="danger" type="submit" disabled={pending || typedKey.trim().toUpperCase() !== projectKey}>
                Delete project
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
