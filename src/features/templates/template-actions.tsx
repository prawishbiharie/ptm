"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useNewProject } from "@/features/projects/new-project";
import { safe } from "@/lib/safe-action";
import { deleteTemplateAction, duplicateTemplateAction } from "./actions";

/** The buttons in a template page's header: start a project from it, duplicate it (to edit a standard one), delete it. */
export function TemplateActions({ uuid, name, builtIn, canEdit, canUse }: { uuid: string; name: string; builtIn: boolean; canEdit: boolean; canUse: boolean }) {
  const router = useRouter();
  const { openFromTemplate } = useNewProject();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function duplicate() {
    setError(null);
    startTransition(async () => {
      const result = await safe(duplicateTemplateAction)(uuid);
      if (result.ok) router.push(`/templates/${result.uuid}`);
      else setError(result.error);
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await safe(deleteTemplateAction)(uuid);
      if (result.ok) router.push("/templates");
      else {
        setConfirming(false);
        setError(result.error);
      }
    });
  }

  return (
    <>
      {error && (
        <span role="alert" className="text-xs text-danger-text">
          {error}
        </span>
      )}
      {canEdit && !builtIn && (
        <Button variant="ghost" onClick={() => setConfirming(true)}>
          <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
          Delete
        </Button>
      )}
      {canEdit && (
        <Button variant="ghost" onClick={duplicate} disabled={pending}>
          <Copy size={14} strokeWidth={1.75} aria-hidden="true" />
          {builtIn ? "Duplicate to edit" : "Duplicate"}
        </Button>
      )}
      {canUse && (
        <Button variant="primary" onClick={() => openFromTemplate(uuid)}>
          Use template
        </Button>
      )}
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete “{name}”?</DialogTitle>
          <DialogDescription className="mt-1.5">Projects already made from it are not changed. This cannot be undone.</DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={remove} disabled={pending}>
              {pending ? "Deleting…" : "Delete template"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
